const { store } = require('../models/store');
const { createAssistanceRequestRecord } = require('../models/AssistanceRequest.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');

function createAssistanceRequest(payload, user) {
  const now = new Date().toISOString();

  if (payload.incidentId) {
    const incident = store.disasterReports.find((r) => r.id === payload.incidentId);
    if (!incident) {
      throw new ApiError(404, `Referenced disaster report '${payload.incidentId}' not found.`);
    }
  }

  const reqRecord = createAssistanceRequestRecord({
    id: generateId('REQ'),
    incidentId: payload.incidentId || null,
    requestedBy: user.id,
    category: payload.category,
    itemName: payload.itemName.trim(),
    quantity: Number(payload.quantity),
    unit: payload.unit || 'units',
    urgency: payload.urgency || 'immediately',
    location: payload.location || '',
    details: payload.details || '',
    createdAt: now,
  });

  store.assistanceRequests.unshift(reqRecord);

  // If attached to an incident, append resource item as well
  if (reqRecord.incidentId) {
    const inc = store.disasterReports.find((r) => r.id === reqRecord.incidentId);
    if (inc) {
      inc.resources.push({
        id: reqRecord.id,
        incidentId: inc.id,
        category: reqRecord.category,
        itemName: reqRecord.itemName,
        quantity: reqRecord.quantity,
        unit: reqRecord.unit,
        urgency: reqRecord.urgency,
        details: reqRecord.details,
        requested: reqRecord.requested,
        allocated: 0,
        dispatched: 0,
        delivered: 0,
        status: 'submitted',
      });
      inc.updatedAt = now;
    }
  }

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Assistance Request Created',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: `${reqRecord.itemName} (${reqRecord.quantity} ${reqRecord.unit}) requested`,
      entityId: reqRecord.id,
      entityType: 'request',
    })
  );

  createNotification(
    {
      targetRole: ROLES.AUTHORITY,
      title: 'New Assistance Request',
      message: `${user.name} requested ${reqRecord.quantity} ${reqRecord.unit} of ${reqRecord.itemName}.`,
      type: 'request',
      priority: reqRecord.urgency === 'immediately' ? 'high' : 'medium',
      entityId: reqRecord.id,
      entityType: 'request',
    },
    user
  );

  return reqRecord;
}

function getAssistanceRequests(filters = {}, user) {
  let list = store.assistanceRequests;
  if (user.role === ROLES.VICTIM) {
    list = list.filter((r) => r.requestedBy === user.id);
  }
  if (filters.status && filters.status !== 'all') {
    list = list.filter((r) => r.status === filters.status);
  }
  if (filters.category && filters.category !== 'all') {
    list = list.filter((r) => r.category === filters.category);
  }
  if (filters.incidentId) {
    list = list.filter((r) => r.incidentId === filters.incidentId);
  }
  return list;
}

function getAssistanceRequestById(id, user) {
  const reqRecord = store.assistanceRequests.find((r) => r.id === id);
  if (!reqRecord) {
    throw new ApiError(404, `Assistance request '${id}' not found.`);
  }
  if (user.role === ROLES.VICTIM && reqRecord.requestedBy !== user.id) {
    throw new ApiError(403, 'You are not authorized to view this assistance request.');
  }
  return reqRecord;
}

function updateAssistanceRequestStatus(id, updates, user) {
  const idx = store.assistanceRequests.findIndex((r) => r.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Assistance request '${id}' not found.`);
  }

  const existing = store.assistanceRequests[idx];
  const now = new Date().toISOString();

  const updated = {
    ...existing,
    status: updates.status || existing.status,
    allocated: updates.allocated !== undefined ? Number(updates.allocated) : existing.allocated,
    dispatched: updates.dispatched !== undefined ? Number(updates.dispatched) : existing.dispatched,
    delivered: updates.delivered !== undefined ? Number(updates.delivered) : existing.delivered,
    updatedAt: now,
    timeline: [
      ...(existing.timeline || []),
      {
        status: updates.status || existing.status,
        timestamp: now,
        note: updates.note || `Updated by ${user.name}`,
      },
    ],
  };

  store.assistanceRequests[idx] = updated;

  // Sync linked incident resource if present
  if (updated.incidentId) {
    const inc = store.disasterReports.find((r) => r.id === updated.incidentId);
    if (inc) {
      inc.resources = inc.resources.map((res) =>
        res.id === updated.id || res.itemName === updated.itemName
          ? {
              ...res,
              allocated: updated.allocated,
              dispatched: updated.dispatched,
              delivered: updated.delivered,
              status: updated.status,
            }
          : res
      );
      inc.updatedAt = now;
    }
  }

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: `Request Status: ${updated.status.toUpperCase()}`,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: `Assistance request ${id} updated to ${updated.status}`,
      entityId: id,
      entityType: 'request',
    })
  );

  createNotification(
    {
      recipientId: existing.requestedBy,
      targetRole: ROLES.VICTIM,
      title: `Assistance Request ${id} Updated`,
      message: `${existing.itemName} status is now ${updated.status.replace(/_/g, ' ')}.`,
      type: 'request',
      priority: 'medium',
      entityId: id,
      entityType: 'request',
    },
    user
  );

  return updated;
}

function trackAssistanceRequest(id, user) {
  const reqRecord = getAssistanceRequestById(id, user);
  const incident = reqRecord.incidentId
    ? store.disasterReports.find((r) => r.id === reqRecord.incidentId) || null
    : null;

  return {
    request: reqRecord,
    progressPercentage:
      reqRecord.requested > 0
        ? Math.min(100, Math.round((reqRecord.delivered / reqRecord.requested) * 100))
        : 0,
    timeline: reqRecord.timeline,
    incidentStatus: incident ? incident.status : null,
  };
}

module.exports = {
  createAssistanceRequest,
  getAssistanceRequests,
  getAssistanceRequestById,
  updateAssistanceRequestStatus,
  trackAssistanceRequest,
};
