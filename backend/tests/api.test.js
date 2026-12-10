const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { MongoMemoryReplSet } = require('mongodb-memory-server');

process.env.NODE_ENV = 'test';

const app = require('../src/app');
const { connectDB, disconnectDB } = require('../src/config/db');
const { seedDatabase } = require('../src/data/seedDataset');
const { createReportRateLimiter } = require('../src/middleware/rateLimitMiddleware');

let replSet;
let mongoUri;
let server;
let baseUrl;

async function api(path, options = {}) {
  const headers = {
    'Content-Type': 'application/json',
    ...(options.headers || {}),
  };
  if (options.token) {
    headers.Authorization = `Bearer ${options.token}`;
  }
  const res = await fetch(`${baseUrl}${path}`, {
    method: options.method || 'GET',
    headers,
    body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('ReliefLink MongoDB + Mongoose Backend API', () => {
  before(async () => {
    if (process.env.MONGODB_URI_TEST) {
      mongoUri = process.env.MONGODB_URI_TEST;
    } else {
      replSet = await MongoMemoryReplSet.create({
        replSet: { count: 1, storageEngine: 'wiredTiger' },
      });
      mongoUri = replSet.getUri('relieflink_test');
    }

    await connectDB(mongoUri);
    await seedDatabase({ reset: true });

    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    if (server) {
      await new Promise((resolve) => server.close(resolve));
    }
    await disconnectDB();
    if (replSet) {
      await replSet.stop();
    }
  });

  it('GET /health returns service readiness status', async () => {
    const res = await api('/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.service, 'ReliefLink API');
    assert.equal(res.data.database, 'connected');
    assert.equal(JSON.stringify(res.data).includes('mongodb'), false);
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res1 = await api('/users/profile');
    assert.equal(res1.status, 401);

    const res2 = await api('/reports', { token: 'invalid.jwt.token' });
    assert.equal(res2.status, 401);

    const res3 = await api('/reports/RL-INC-001');
    assert.equal(res3.status, 401);
  });

  it('registers victim, volunteer, and donor accounts and hashes passwords', async () => {
    const victimRes = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Victim',
        email: 'victim.test@example.com',
        phone: '+91-9000000001',
        password: 'password123',
        role: 'victim',
      },
    });
    assert.equal(victimRes.status, 201);
    assert.ok(victimRes.data.data.token);
    assert.equal(victimRes.data.data.user.role, 'victim');
    assert.equal(victimRes.data.data.user.passwordHash, undefined);
    assert.equal(victimRes.data.data.user._id, undefined);

    const dupRes = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Dup Victim',
        email: 'VICTIM.TEST@example.com',
        password: 'password123',
        role: 'victim',
      },
    });
    assert.equal(dupRes.status, 409);

    const authRegRes = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Fake Admin',
        email: 'fakeadmin@example.com',
        password: 'password123',
        role: 'authority',
      },
    });
    assert.equal(authRegRes.status, 403);

    const volRes = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Volunteer',
        email: 'vol.test@example.com',
        phone: '+91-9000000002',
        password: 'password123',
        role: 'volunteer',
        skills: ['First Aid', 'Logistics'],
        location: 'Thane West',
        available: true,
      },
    });
    assert.equal(volRes.status, 201);
    assert.equal(volRes.data.data.user.role, 'volunteer');

    const donorRes = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Test Donor',
        email: 'donor.test@example.com',
        phone: '+91-9000000003',
        password: 'password123',
        role: 'donor',
        organisation: 'Care Org',
      },
    });
    assert.equal(donorRes.status, 201);
    assert.equal(donorRes.data.data.user.role, 'donor');
  });

  it('handles login, invalid credentials, wrong role, and profile updates', async () => {
    const badLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'priya.sharma@demo.com', password: 'wrongpassword' },
    });
    assert.equal(badLogin.status, 401);

    const wrongPortal = await api('/auth/login', {
      method: 'POST',
      body: { email: 'priya.sharma@demo.com', password: 'demo123', role: 'authority' },
    });
    assert.equal(wrongPortal.status, 403);

    const okLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'priya.sharma@demo.com', password: 'demo123', role: 'victim' },
    });
    assert.equal(okLogin.status, 200);
    const token = okLogin.data.data.token;
    assert.ok(token);

    const profileRes = await api('/users/profile', { token });
    assert.equal(profileRes.status, 200);
    assert.equal(profileRes.data.data.email, 'priya.sharma@demo.com');

    const updateRes = await api('/users/profile', {
      method: 'PUT',
      token,
      body: { phone: '+91-9999999999', address: 'Updated Colony' },
    });
    assert.equal(updateRes.status, 200);
    assert.equal(updateRes.data.data.phone, '+91-9999999999');
  });

  it('enforces role restrictions and bootstrap scoping across portals', async () => {
    const victimLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'victim.test@example.com', password: 'password123' },
    });
    const donorLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'donor.test@example.com', password: 'password123' },
    });
    const volLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'vol.test@example.com', password: 'password123' },
    });

    const victimToken = victimLogin.data.data.token;
    const donorToken = donorLogin.data.data.token;
    const volToken = volLogin.data.data.token;

    // Victim cannot delete report
    const delAttempt = await api('/reports/RL-INC-001', { method: 'DELETE', token: victimToken });
    assert.equal(delAttempt.status, 403);

    // Donor cannot access reports or inventory
    const donorReports = await api('/reports', { token: donorToken });
    assert.equal(donorReports.status, 403);

    // Donor bootstrap must expose only permitted data (no incidents, inventory, volunteers, etc.)
    const donorBoot = await api('/operations/bootstrap', { token: donorToken });
    assert.equal(donorBoot.status, 200);
    assert.deepEqual(donorBoot.data.data.incidents, []);
    assert.deepEqual(donorBoot.data.data.inventory, []);
    assert.deepEqual(donorBoot.data.data.volunteers, []);
    assert.deepEqual(donorBoot.data.data.assignments, []);
    assert.deepEqual(donorBoot.data.data.auditLog, []);
    assert.deepEqual(donorBoot.data.data.assistanceRequests, []);

    // Victim cannot create volunteer assignment
    const assignAttempt = await api('/assignments', {
      method: 'POST',
      token: victimToken,
      body: { volunteerId: 'VOL001', incidentId: 'RL-INC-001', taskCategory: 'Test', taskObjective: 'Test' },
    });
    assert.equal(assignAttempt.status, 403);

    // Volunteer cannot verify credentials
    const verifyAttempt = await api('/volunteers/VOL001/verify', {
      method: 'PATCH',
      token: volToken,
      body: { credentialType: 'identity' },
    });
    assert.equal(verifyAttempt.status, 403);
  });

  it('allows unauthenticated guest emergency reports with narrow allowlist, optional GPS, and strict privacy', async () => {
    // Rejects oversized payload (>64kb)
    const bigPayload = {
      disasterType: 'flood',
      location: { address: 'Main St', locality: 'Kalyan' },
      description: 'A'.repeat(70 * 1024),
    };
    const bigRes = await api('/reports', { method: 'POST', body: bigPayload });
    assert.equal(bigRes.status, 413);

    // Guest submission without GPS and with attempted privileged field injection
    const guestRes = await api('/reports', {
      method: 'POST',
      body: {
        disasterType: 'landslide',
        title: 'Road blocked near hill',
        description: 'Mudslide blocking main road',
        location: { address: 'Plot 8, Hill Road', locality: 'Bhiwandi' },
        impactAssessment: { lifeThreatening: '1-5', injured: '0', evacuation: '10-25', situationIndicator: 'severe' },
        resources: [{ category: 'water', itemName: 'Water Cans', quantity: 10, unit: 'cans', urgency: 'immediately' }],
        evidence: ['Photo taken at gate'],
        // Attempted privileged injection (must be ignored)
        verificationStatus: 'verified',
        status: 'closed',
        reportedBy: 'V001',
      },
    });
    assert.equal(guestRes.status, 201);
    assert.ok(guestRes.data.referenceId);
    const guestReportId = guestRes.data.data.id;
    assert.equal(guestRes.data.data.reportedBy, null);
    assert.equal(guestRes.data.data.verificationStatus, 'pending');
    assert.equal(guestRes.data.data.status, 'submitted');
    assert.equal(guestRes.data.data.location.lat, undefined);
    assert.equal(guestRes.data.data.location.lng, undefined);

    // Reference ID alone grants no read or edit access
    const unauthRead = await api(`/reports/${guestReportId}`);
    assert.equal(unauthRead.status, 401);
    const unauthEdit = await api(`/reports/${guestReportId}`, {
      method: 'PATCH',
      body: { title: 'Tampered' },
    });
    assert.equal(unauthEdit.status, 401);

    // Signed-in victim cannot read or edit guest report
    const victimLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'priya.sharma@demo.com', password: 'demo123' },
    });
    const victimToken = victimLogin.data.data.token;
    const victimReadGuest = await api(`/reports/${guestReportId}`, { token: victimToken });
    assert.equal(victimReadGuest.status, 403);

    // Authority CAN view and verify guest report
    const authLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'collector@district.gov.in', password: 'admin123' },
    });
    const authToken = authLogin.data.data.token;

    const authVerifyGuest = await api(`/reports/${guestReportId}`, {
      method: 'PATCH',
      token: authToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(authVerifyGuest.status, 200);
    assert.equal(authVerifyGuest.data.data.verificationStatus, 'verified');

    // Verifying a guest report must NOT broadcast a victim notification to Priya
    const victimNotifs = await api('/notifications', { token: victimToken });
    assert.equal(
      victimNotifs.data.data.some((n) => n.entityId === guestReportId),
      false
    );
  });

  it('supports disaster report creation, scoping, authority triage, and deletion', async () => {
    const victimLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'victim.test@example.com', password: 'password123' },
    });
    const authLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'collector@district.gov.in', password: 'admin123' },
    });

    const victimToken = victimLogin.data.data.token;
    const authToken = authLogin.data.data.token;

    const createRes = await api('/reports', {
      method: 'POST',
      token: victimToken,
      body: {
        disasterType: 'fire',
        title: 'Warehouse fire in Sector 9',
        description: 'Smoke visible from main road',
        location: { address: 'Plot 14, Sector 9', locality: 'Bhiwandi' },
        impactAssessment: { lifeThreatening: '1-5', injured: '0', evacuation: '10-25', situationIndicator: 'severe' },
        resources: [{ category: 'medical', itemName: 'First Aid Kits', quantity: 5, unit: 'kits', urgency: 'immediately' }],
      },
    });
    assert.equal(createRes.status, 201);
    const reportId = createRes.data.data.id;
    assert.equal(createRes.data.data.reportedBy, victimLogin.data.data.user.id);

    // Victim sees only own reports
    const myReports = await api('/reports', { token: victimToken });
    assert.equal(myReports.status, 200);
    assert.ok(myReports.data.data.every((r) => r.reportedBy === victimLogin.data.data.user.id));

    // Victim cannot view V001's seeded report
    const otherReport = await api('/reports/RL-INC-001', { token: victimToken });
    assert.equal(otherReport.status, 403);

    // Authority verifies and adds note
    const verifyRes = await api(`/reports/${reportId}`, {
      method: 'PATCH',
      token: authToken,
      body: { verificationStatus: 'verified' },
    });
    assert.equal(verifyRes.status, 200);
    assert.equal(verifyRes.data.data.verificationStatus, 'verified');

    const noteRes = await api(`/reports/${reportId}/notes`, {
      method: 'POST',
      token: authToken,
      body: { note: 'Fire brigade dispatched.' },
    });
    assert.equal(noteRes.status, 201);
    assert.equal(noteRes.data.data.notes.length, 1);

    // Authority deletes the test report
    const delRes = await api(`/reports/${reportId}`, { method: 'DELETE', token: authToken });
    assert.equal(delRes.status, 200);
  });

  it('supports assistance request lifecycle and tracking', async () => {
    const victimLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'priya.sharma@demo.com', password: 'demo123' },
    });
    const authLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'collector@district.gov.in', password: 'admin123' },
    });

    const victimToken = victimLogin.data.data.token;
    const authToken = authLogin.data.data.token;

    const createReq = await api('/requests', {
      method: 'POST',
      token: victimToken,
      body: {
        incidentId: 'RL-INC-001',
        category: 'water',
        itemName: 'Purified Water Cans',
        quantity: 20,
        unit: 'cans',
        urgency: 'immediately',
      },
    });
    assert.equal(createReq.status, 201);
    const reqId = createReq.data.data.id;

    const updateStatus = await api(`/requests/${reqId}/status`, {
      method: 'PATCH',
      token: authToken,
      body: { status: 'partially_delivered', allocated: 20, dispatched: 20, delivered: 10 },
    });
    assert.equal(updateStatus.status, 200);
    assert.equal(updateStatus.data.data.delivered, 10);

    const trackRes = await api(`/requests/${reqId}/track`, { token: victimToken });
    assert.equal(trackRes.status, 200);
    assert.equal(trackRes.data.data.progressPercentage, 50);
  });

  it('supports volunteer availability, assignments with incident/request consistency, and task updates', async () => {
    const volLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'vol.test@example.com', password: 'password123' },
    });
    const authLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'collector@district.gov.in', password: 'admin123' },
    });

    const volId = volLogin.data.data.user.id;
    const volToken = volLogin.data.data.token;
    const authToken = authLogin.data.data.token;

    const availRes = await api(`/volunteers/${volId}/availability`, {
      method: 'PATCH',
      token: volToken,
      body: { availability: false },
    });
    assert.equal(availRes.status, 200);
    assert.equal(availRes.data.data.availability, false);

    // REQ-001 belongs to RL-INC-001, so assigning it to RL-INC-002 must fail with 400
    const mismatchAssign = await api('/assignments', {
      method: 'POST',
      token: authToken,
      body: {
        volunteerId: volId,
        incidentId: 'RL-INC-002',
        requestId: 'REQ-001',
        taskCategory: 'Food & Ration Logistics',
        taskObjective: 'Mismatched request test',
      },
    });
    assert.equal(mismatchAssign.status, 400);

    const assignRes = await api('/assignments', {
      method: 'POST',
      token: authToken,
      body: {
        volunteerId: volId,
        incidentId: 'RL-INC-002',
        requestId: 'REQ-003',
        taskCategory: 'Food & Ration Logistics',
        taskObjective: 'Deliver 30 ration kits to Navi Colony',
      },
    });
    assert.equal(assignRes.status, 201);
    const asnId = assignRes.data.data.id;

    const volTasks = await api(`/volunteers/${volId}/assignments`, { token: volToken });
    assert.equal(volTasks.status, 200);
    assert.ok(volTasks.data.data.some((a) => a.id === asnId));

    const bootstrap = await api('/operations/bootstrap', { token: volToken });
    assert.equal(bootstrap.status, 200);
    assert.ok(bootstrap.data.data.assignments.some((a) => a.id === asnId));

    const other = await api('/auth/login', {
      method: 'POST',
      body: { email: 'rohit.desai@demo.com', password: 'demo123' },
    });
    assert.equal(other.status, 200);
    const otherBootstrap = await api('/operations/bootstrap', { token: other.data.data.token });
    assert.equal(otherBootstrap.status, 200);
    assert.ok(!otherBootstrap.data.data.assignments.some((a) => a.id === asnId));

    const statusRes = await api(`/assignments/${asnId}/status`, {
      method: 'PATCH',
      token: volToken,
      body: { status: 'completed', progressNotes: 'Delivered all kits', deliveredUnits: 10 },
    });
    assert.equal(statusRes.status, 200);
    assert.equal(statusRes.data.data.assignment.status, 'completed');
  });

  it('supports donations, tracking, inspection with duplicate guard, and notifications', async () => {
    const donorLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'donor.test@example.com', password: 'password123' },
    });
    const authLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'collector@district.gov.in', password: 'admin123' },
    });

    const donorToken = donorLogin.data.data.token;
    const authToken = authLogin.data.data.token;

    const donRes = await api('/donations', {
      method: 'POST',
      token: donorToken,
      body: {
        type: 'material',
        preferredZone: 'Kalyan Nagar',
        preferredCategory: 'shelter',
        items: [{ name: 'Emergency Tents', category: 'shelter', quantity: 25, unit: 'tents', condition: 'new' }],
      },
    });
    assert.equal(donRes.status, 201);
    const donId = donRes.data.data.id;

    const trackDon = await api(`/donations/${donId}/track`, { token: donorToken });
    assert.equal(trackDon.status, 200);

    const inspectDon = await api(`/donations/${donId}/status`, {
      method: 'PATCH',
      token: authToken,
      body: { approved: true, inspectionNotes: 'Tents inspected and sealed.' },
    });
    assert.equal(inspectDon.status, 200);
    assert.equal(inspectDon.data.data.donation.status, 'added_to_inventory');
    assert.equal(inspectDon.data.data.addedInventory.length, 1);

    // Duplicate approval attempt must be rejected with 409
    const dupInspect = await api(`/donations/${donId}/status`, {
      method: 'PATCH',
      token: authToken,
      body: { approved: true, inspectionNotes: 'Retry' },
    });
    assert.equal(dupInspect.status, 409);

    // Notifications create, list, mark read
    const notifCreate = await api('/notifications', {
      method: 'POST',
      token: authToken,
      body: {
        recipientId: donorLogin.data.data.user.id,
        targetRole: 'donor',
        title: 'Thank You',
        message: 'Your tents are now deployed.',
      },
    });
    assert.equal(notifCreate.status, 201);
    const notifId = notifCreate.data.data.id;

    const notifList = await api('/notifications', { token: donorToken });
    assert.equal(notifList.status, 200);
    assert.ok(notifList.data.data.some((n) => n.id === notifId));

    const notifRead = await api(`/notifications/${notifId}/read`, {
      method: 'PATCH',
      token: donorToken,
    });
    assert.equal(notifRead.status, 200);
    assert.equal(notifRead.data.data.read, true);
  });

  it('supports atomic inventory allocation creating a distribution, over-delivery guard, announcements, and audit logs', async () => {
    const authLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'collector@district.gov.in', password: 'admin123' },
    });
    const authToken = authLogin.data.data.token;

    const bootstrapRes = await api('/operations/bootstrap', { token: authToken });
    assert.equal(bootstrapRes.status, 200);
    assert.ok(Array.isArray(bootstrapRes.data.data.incidents));
    assert.ok(Array.isArray(bootstrapRes.data.data.inventory));
    assert.ok(Array.isArray(bootstrapRes.data.data.facilities));

    const addInv = await api('/inventory', {
      method: 'POST',
      token: authToken,
      body: {
        name: 'Solar Lanterns',
        category: 'shelter',
        totalStock: 100,
        unit: 'units',
        warehouse: 'Central Warehouse – Thane',
      },
    });
    assert.equal(addInv.status, 201);
    const invId = addInv.data.data.id;

    // Over-allocation must fail with 400 and leave stock intact
    const overAlloc = await api(`/inventory/${invId}/allocate`, {
      method: 'POST',
      token: authToken,
      body: { incidentId: 'RL-INC-001', quantity: 150 },
    });
    assert.equal(overAlloc.status, 400);

    // Valid allocation with Idempotency-Key creates distribution + updates stock + incident
    const allocRes = await api(`/inventory/${invId}/allocate`, {
      method: 'POST',
      token: authToken,
      headers: { 'Idempotency-Key': 'alloc-test-key-1' },
      body: { incidentId: 'RL-INC-001', quantity: 25 },
    });
    assert.equal(allocRes.status, 200);
    assert.equal(allocRes.data.data.inventoryItem.availableStock, 75);
    assert.equal(allocRes.data.data.inventoryItem.reservedStock, 25);
    assert.ok(allocRes.data.data.distribution);
    assert.equal(allocRes.data.data.distribution.quantity, 25);
    const distId = allocRes.data.data.distribution.id;

    // Duplicate retry with same Idempotency-Key returns same distribution without double-deducting
    const retryAlloc = await api(`/inventory/${invId}/allocate`, {
      method: 'POST',
      token: authToken,
      headers: { 'Idempotency-Key': 'alloc-test-key-1' },
      body: { incidentId: 'RL-INC-001', quantity: 25 },
    });
    assert.equal(retryAlloc.status, 200);
    assert.equal(retryAlloc.data.data.inventoryItem.availableStock, 75);

    // Over-delivery must be rejected
    const overDeliver = await api(`/distributions/${distId}/deliver`, {
      method: 'PATCH',
      token: authToken,
      body: { deliveredQuantity: 30 },
    });
    assert.equal(overDeliver.status, 400);

    // Full delivery succeeds and updates confirmer name + ID
    const deliverRes = await api(`/distributions/${distId}/deliver`, {
      method: 'PATCH',
      token: authToken,
      body: { deliveredQuantity: 25 },
    });
    assert.equal(deliverRes.status, 200);
    assert.equal(deliverRes.data.data.status, 'delivered');
    assert.equal(deliverRes.data.data.deliveredQuantity, 25);
    assert.equal(deliverRes.data.data.confirmedBy, 'District Collector Raj Patel');
    assert.equal(deliverRes.data.data.confirmedById, 'AUTH001');

    // Duplicate delivery on already delivered distribution returns 409
    const dupDeliver = await api(`/distributions/${distId}/deliver`, {
      method: 'PATCH',
      token: authToken,
      body: { deliveredQuantity: 5 },
    });
    assert.equal(dupDeliver.status, 409);

    const annCreate = await api('/announcements', {
      method: 'POST',
      token: authToken,
      body: {
        title: 'Test Advisory',
        message: 'Keep emergency kits ready.',
        audience: ['all'],
        priority: 'high',
      },
    });
    assert.equal(annCreate.status, 201);
    assert.equal(annCreate.data.data.publishedBy, 'District Collector Raj Patel');
    assert.equal(annCreate.data.data.publishedById, 'AUTH001');
    const annId = annCreate.data.data.id;

    const annDel = await api(`/announcements/${annId}`, {
      method: 'DELETE',
      token: authToken,
    });
    assert.equal(annDel.status, 200);

    const auditRes = await api('/audit-logs', { token: authToken });
    assert.equal(auditRes.status, 200);
    assert.ok(auditRes.data.data.length > 0);
  });

  it('persists data across database disconnect/reconnect and reports 503 when DB is unavailable', async () => {
    const authLogin = await api('/auth/login', {
      method: 'POST',
      body: { email: 'collector@district.gov.in', password: 'admin123' },
    });
    const authToken = authLogin.data.data.token;

    const persistReport = await api('/reports', {
      method: 'POST',
      body: {
        disasterType: 'cyclone',
        title: 'Persistence Check Incident',
        location: { address: 'Coastal Sector 1', locality: 'Thane' },
      },
    });
    assert.equal(persistReport.status, 201);
    const createdId = persistReport.data.data.id;

    // Disconnect DB -> /health returns 503 without leaking connection details
    await disconnectDB();
    const downHealth = await api('/health');
    assert.equal(downHealth.status, 503);
    assert.equal(downHealth.data.success, false);
    assert.equal(downHealth.data.database, 'unavailable');

    // Reconnect DB -> /health returns 200 and record persists
    await connectDB(mongoUri);
    const upHealth = await api('/health');
    assert.equal(upHealth.status, 200);

    const fetched = await api(`/reports/${createdId}`, { token: authToken });
    assert.equal(fetched.status, 200);
    assert.equal(fetched.data.data.title, 'Persistence Check Incident');
  });

  it('enforces rate limiting on emergency report submissions', async () => {
    const express = require('express');
    const limitedApp = express();
    limitedApp.use(express.json());
    limitedApp.post(
      '/test-reports',
      createReportRateLimiter({ windowMs: 60000, max: 2 }),
      (_req, res) => res.status(201).json({ success: true })
    );

    const tmpServer = await new Promise((resolve) => {
      const s = limitedApp.listen(0, () => resolve(s));
    });
    try {
      const { port } = tmpServer.address();
      const url = `http://127.0.0.1:${port}/test-reports`;
      const r1 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const r2 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      const r3 = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: '{}' });
      assert.equal(r1.status, 201);
      assert.equal(r2.status, 201);
      assert.equal(r3.status, 429);
    } finally {
      await new Promise((resolve) => tmpServer.close(resolve));
    }
  });
});
