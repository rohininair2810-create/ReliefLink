const mongoose = require('mongoose');
const { AssistanceRequest, DisasterReport, AuditLog } = require('../models');
const {
  createAssistanceRequestRecord,
  REQUEST_STATUSES,
} = require('../models/AssistanceRequest.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const { cleanDoc, cleanDocs } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');

async function createAssistanceRequest(payload, user) {
  const now = new Date().toISOString();

  if (payload.incidentId) {
    const incidentExists = await DisasterReport.exists({ id: payload.incidentId });
    if (!incidentExists) {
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

  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      const [doc] = await AssistanceRequest.create([reqRecord], { session });
      created = doc;

      if (reqRecord.incidentId) {
        await DisasterReport.findOneAndUpdate(
          { id: reqRecord.incidentId },
          {
            $push: {
              resources: {
                id: reqRecord.id,
                incidentId: reqRecord.incidentId,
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
              },
            },
            $set: { updatedAt: now },
          },
          { session }
        );
      }

      await AuditLog.create(
        [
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
          }),
        ],
        { session }
      );

      await createNotification(
        {
          targetRole: ROLES.AUTHORITY,
          title: 'New Assistance Request',
          message: `${user.name} requested ${reqRecord.quantity} ${reqRecord.unit} of ${reqRecord.itemName}.`,
          type: 'request',
          priority: reqRecord.urgency === 'immediately' ? 'high' : 'medium',
          entityId: reqRecord.id,
          entityType: 'request',
        },
        user,
        session
      );
    });
  } finally {
    await session.endSession();
  }

  return cleanDoc(created);
}

async function getAssistanceRequests(filters = {}, user) {
  const query = {};
  if (user.role === ROLES.VICTIM) {
    query.requestedBy = user.id;
  }
  if (filters.status && filters.status !== 'all') {
    query.status = filters.status;
  }
  if (filters.category && filters.category !== 'all') {
    query.category = filters.category;
  }
  if (filters.incidentId) {
    query.incidentId = filters.incidentId;
  }

  const docs = await AssistanceRequest.find(query).sort({ createdAt: -1 }).lean();
  return cleanDocs(docs);
}

async function getAssistanceRequestById(id, user) {
  const reqRecord = await AssistanceRequest.findOne({ id }).lean();
  if (!reqRecord) {
    throw new ApiError(404, `Assistance request '${id}' not found.`);
  }
  if (user.role === ROLES.VICTIM && reqRecord.requestedBy !== user.id) {
    throw new ApiError(403, 'You are not authorized to view this assistance request.');
  }
  return cleanDoc(reqRecord);
}

async function updateAssistanceRequestStatus(id, updates, user) {
  const existing = await AssistanceRequest.findOne({ id }).lean();
  if (!existing) {
    throw new ApiError(404, `Assistance request '${id}' not found.`);
  }

  if (updates.status && !REQUEST_STATUSES.includes(updates.status)) {
    throw new ApiError(400, `Invalid status '${updates.status}'.`);
  }

  const nextStatus = updates.status || existing.status;
  const nextAllocated =
    updates.allocated !== undefined ? Number(updates.allocated) : existing.allocated;
  const nextDispatched =
    updates.dispatched !== undefined ? Number(updates.dispatched) : existing.dispatched;
  const nextDelivered =
    updates.delivered !== undefined ? Number(updates.delivered) : existing.delivered;

  if (
    !Number.isFinite(nextAllocated) ||
    !Number.isFinite(nextDispatched) ||
    !Number.isFinite(nextDelivered) ||
    nextAllocated < 0 ||
    nextDispatched < 0 ||
    nextDelivered < 0
  ) {
    throw new ApiError(400, 'Resource quantities cannot be negative.');
  }
  if (nextDelivered > existing.requested) {
    throw new ApiError(400, 'Delivered quantity cannot exceed requested quantity.');
  }

  const now = new Date().toISOString();
  const timelineEntry = {
    status: nextStatus,
    timestamp: now,
    note: updates.note || `Updated by ${user.name}`,
  };

  const session = await mongoose.startSession();
  let updatedDoc;
  try {
    await session.withTransaction(async () => {
      updatedDoc = await AssistanceRequest.findOneAndUpdate(
        { id },
        {
          $set: {
            status: nextStatus,
            allocated: nextAllocated,
            dispatched: nextDispatched,
            delivered: nextDelivered,
            updatedAt: now,
          },
          $push: { timeline: timelineEntry },
        },
        { returnDocument: 'after', session }
      ).lean();

      if (updatedDoc.incidentId) {
        const inc = await DisasterReport.findOne({ id: updatedDoc.incidentId }).session(session);
        if (inc) {
          inc.resources = inc.resources.map((res) =>
            res.id === updatedDoc.id || res.itemName === updatedDoc.itemName
              ? {
                  ...(typeof res.toObject === 'function' ? res.toObject() : res),
                  allocated: updatedDoc.allocated,
                  dispatched: updatedDoc.dispatched,
                  delivered: updatedDoc.delivered,
                  status: updatedDoc.status,
                }
              : res
          );
          inc.updatedAt = now;
          await inc.save({ session });
        }
      }

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: `Request Status: ${nextStatus.toUpperCase()}`,
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            timestamp: now,
            details: `Assistance request ${id} updated to ${nextStatus}`,
            entityId: id,
            entityType: 'request',
          }),
        ],
        { session }
      );

      if (existing.requestedBy) {
        await createNotification(
          {
            recipientId: existing.requestedBy,
            targetRole: ROLES.VICTIM,
            title: `Assistance Request ${id} Updated`,
            message: `${existing.itemName} status is now ${nextStatus.replace(/_/g, ' ')}.`,
            type: 'request',
            priority: 'medium',
            entityId: id,
            entityType: 'request',
          },
          user,
          session
        );
      }
    });
  } finally {
    await session.endSession();
  }

  return cleanDoc(updatedDoc);
}

async function trackAssistanceRequest(id, user) {
  const reqRecord = await getAssistanceRequestById(id, user);
  const incident = reqRecord.incidentId
    ? await DisasterReport.findOne({ id: reqRecord.incidentId }).lean()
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
