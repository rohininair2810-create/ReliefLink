const { store } = require('../models/store');
const {
  createInventoryRecord,
  createAnnouncementRecord,
  createAuditEntryRecord,
} = require('../models/Operations.model');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');
const reportService = require('./reportService');
const volunteerService = require('./volunteerService');
const assignmentService = require('./assignmentService');
const donationService = require('./donationService');
const notificationService = require('./notificationService');

function getBootstrapData(user) {
  const incidents = reportService.getReports({}, user);
  const volunteers =
    user.role === ROLES.AUTHORITY
      ? store.volunteerProfiles
      : user.role === ROLES.VOLUNTEER
      ? volunteerService.getVolunteerProfiles({}, user)
      : [];
  const assignments =
    user.role === ROLES.AUTHORITY || user.role === ROLES.VOLUNTEER
      ? assignmentService.getAssignments({}, user)
      : [];
  const donations =
    user.role === ROLES.AUTHORITY || user.role === ROLES.DONOR
      ? donationService.getDonations({}, user)
      : [];
  const inventory = user.role === ROLES.AUTHORITY ? store.inventory : [];
  const distributions = user.role === ROLES.AUTHORITY ? store.distributions : [];
  const ngos = store.ngos;
  const facilities = store.facilities;
  const announcements = getAnnouncements(user);
  const auditLog = user.role === ROLES.AUTHORITY ? store.auditLogs : [];
  const notifications = notificationService.getNotificationsForUser(user);

  return {
    incidents,
    volunteers,
    inventory,
    donations,
    facilities,
    ngos,
    announcements,
    distributions,
    assignments,
    auditLog,
    notifications,
  };
}

function getInventory() {
  return store.inventory;
}

function createInventoryItem(payload, user) {
  const item = createInventoryRecord({
    id: generateId('INV'),
    name: payload.name,
    category: payload.category,
    totalStock: payload.totalStock,
    reservedStock: 0,
    availableStock: payload.totalStock,
    requiredStock: payload.requiredStock || payload.totalStock,
    warehouse: payload.warehouse,
    unit: payload.unit,
  });
  store.inventory.unshift(item);

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Inventory Stock Added',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Added ${item.totalStock} ${item.unit} of ${item.name} at ${item.warehouse}`,
      entityId: item.id,
      entityType: 'inventory',
    })
  );

  return item;
}

function allocateInventory(inventoryId, { incidentId, quantity }, user) {
  const itemIdx = store.inventory.findIndex((i) => i.id === inventoryId);
  if (itemIdx === -1) {
    throw new ApiError(404, `Inventory item '${inventoryId}' not found.`);
  }

  const item = store.inventory[itemIdx];
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new ApiError(400, 'Allocation quantity must be greater than 0.');
  }
  if (qty > item.availableStock) {
    throw new ApiError(
      400,
      `Cannot allocate ${qty} ${item.unit}. Only ${item.availableStock} ${item.unit} available.`
    );
  }

  const incIdx = store.disasterReports.findIndex((r) => r.id === incidentId);
  if (incIdx === -1) {
    throw new ApiError(404, `Target incident '${incidentId}' not found.`);
  }

  const now = new Date().toISOString();
  const updatedItem = {
    ...item,
    reservedStock: item.reservedStock + qty,
    availableStock: item.availableStock - qty,
    lastUpdated: now,
  };
  store.inventory[itemIdx] = updatedItem;

  const incident = store.disasterReports[incIdx];
  const updatedResources = incident.resources.map((r) =>
    r.category === item.category
      ? { ...r, allocated: r.allocated + qty, status: 'resources_allocated' }
      : r
  );
  const updatedIncident = {
    ...incident,
    resources: updatedResources,
    status: 'resources_allocated',
    updatedAt: now,
  };
  store.disasterReports[incIdx] = updatedIncident;

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Supplies Allocated',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: `Allocated ${qty} ${item.unit} of ${item.name} to ${incidentId}`,
      entityId: item.id,
      entityType: 'inventory',
    })
  );

  return { inventoryItem: updatedItem, incident: updatedIncident };
}

function getDistributions() {
  return store.distributions;
}

function confirmDistributionDelivery(id, quantityDelivered, user) {
  const idx = store.distributions.findIndex((d) => d.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Distribution '${id}' not found.`);
  }

  const existing = store.distributions[idx];
  const qty = Number(quantityDelivered);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new ApiError(400, 'Delivered quantity must be greater than 0.');
  }

  const newDelivered = Math.min(existing.quantity, existing.deliveredQuantity + qty);
  const isCompleted = newDelivered >= existing.quantity;

  const updated = {
    ...existing,
    deliveredQuantity: newDelivered,
    status: isCompleted ? 'delivered' : 'partially_delivered',
    updatedAt: new Date().toISOString(),
    confirmedBy: user.name,
  };
  store.distributions[idx] = updated;

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Delivery Confirmed',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Distribution ${id}: ${newDelivered}/${existing.quantity} delivered`,
      entityId: id,
      entityType: 'distribution',
    })
  );

  return updated;
}

function getFacilities() {
  return store.facilities;
}

function getNGOs() {
  return store.ngos;
}

function getAnnouncements(user) {
  if (!user || user.role === ROLES.AUTHORITY) {
    return store.announcements;
  }
  const roleAudienceMap = {
    victim: 'victims',
    volunteer: 'volunteers',
    donor: 'donors',
  };
  const key = roleAudienceMap[user.role];
  return store.announcements.filter(
    (a) => a.audience.includes('all') || (key && a.audience.includes(key))
  );
}

function createAnnouncement(payload, user) {
  const ann = createAnnouncementRecord({
    id: generateId('ANN'),
    title: payload.title,
    message: payload.message,
    audience: Array.isArray(payload.audience) ? payload.audience : [payload.audience || 'all'],
    priority: payload.priority || 'medium',
    publishedBy: user.name,
  });
  store.announcements.unshift(ann);

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Announcement Broadcast',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Broadcast "${ann.title}" to ${ann.audience.join(', ')}`,
      entityId: ann.id,
      entityType: 'announcement',
    })
  );

  return ann;
}

function deleteAnnouncement(id, user) {
  const idx = store.announcements.findIndex((a) => a.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Announcement '${id}' not found.`);
  }
  const [removed] = store.announcements.splice(idx, 1);

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Announcement Deleted',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Removed announcement ${id}`,
      entityId: id,
      entityType: 'announcement',
    })
  );

  return removed;
}

function getAuditLogs() {
  return store.auditLogs;
}

module.exports = {
  getBootstrapData,
  getInventory,
  createInventoryItem,
  allocateInventory,
  getDistributions,
  confirmDistributionDelivery,
  getFacilities,
  getNGOs,
  getAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  getAuditLogs,
};
