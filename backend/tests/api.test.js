const { describe, it, before, after } = require('node:test');
const assert = require('node:assert/strict');
const app = require('../src/app');
const { initializeStore } = require('../src/models/store');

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
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  return { status: res.status, data };
}

describe('ReliefLink Phase 1 Backend API', () => {
  before(async () => {
    await initializeStore();
    await new Promise((resolve) => {
      server = app.listen(0, () => {
        const { port } = server.address();
        baseUrl = `http://127.0.0.1:${port}/api`;
        resolve();
      });
    });
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
  });

  it('GET /health returns service status', async () => {
    const res = await api('/health');
    assert.equal(res.status, 200);
    assert.equal(res.data.success, true);
    assert.equal(res.data.service, 'ReliefLink API');
  });

  it('rejects unauthenticated access to protected routes', async () => {
    const res1 = await api('/users/profile');
    assert.equal(res1.status, 401);

    const res2 = await api('/reports', { token: 'invalid.jwt.token' });
    assert.equal(res2.status, 401);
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

    const dupRes = await api('/auth/register', {
      method: 'POST',
      body: {
        name: 'Dup Victim',
        email: 'victim.test@example.com',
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

  it('enforces role restrictions across portals', async () => {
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

  it('supports volunteer availability, assignments, and task updates', async () => {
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

    const assignRes = await api('/assignments', {
      method: 'POST',
      token: authToken,
      body: {
        volunteerId: volId,
        incidentId: 'RL-INC-002',
        taskCategory: 'Food & Ration Logistics',
        taskObjective: 'Deliver 30 ration kits to Navi Colony',
      },
    });
    assert.equal(assignRes.status, 201);
    const asnId = assignRes.data.data.id;

    const volTasks = await api(`/volunteers/${volId}/assignments`, { token: volToken });
    assert.equal(volTasks.status, 200);
    assert.ok(volTasks.data.data.some((a) => a.id === asnId));

    // Exercise the exact bootstrap endpoint consumed by the React frontend.
    const bootstrap = await api('/operations/bootstrap', { token: volToken });
    assert.equal(bootstrap.status, 200);
    assert.ok(bootstrap.data.data.assignments.some((a) => a.id === asnId));
    const other = await api('/auth/login', {
      method: 'POST', body: { email: 'rohit.desai@demo.com', password: 'demo123' },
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

  it('supports donations, tracking, inspection, and notifications', async () => {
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

  it('supports authority operations: bootstrap, inventory allocation, distributions, announcements, and audit logs', async () => {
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

    const allocRes = await api(`/inventory/${invId}/allocate`, {
      method: 'POST',
      token: authToken,
      body: { incidentId: 'RL-INC-001', quantity: 25 },
    });
    assert.equal(allocRes.status, 200);
    assert.equal(allocRes.data.data.inventoryItem.availableStock, 75);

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
});
