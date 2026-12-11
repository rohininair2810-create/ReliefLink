const mongoose = require('mongoose');
const { DisasterReport, AssistanceRequest, AuditLog } = require('../models');
const {
  createDisasterReportRecord,
  INCIDENT_STATUSES,
  SEVERITY_LEVELS,
  VERIFICATION_STATUSES,
} = require('../models/DisasterReport.model');
const {
  createAssistanceRequestRecord,
  RESOURCE_CATEGORIES,
  URGENCY_LEVELS,
} = require('../models/AssistanceRequest.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const { cleanDoc, cleanDocs } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');
const { addGenerativeTriage } = require('./generativeTriage');

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function pickCreateReportPayload(payload = {}) {
  const locInput = payload.location || {};
  const location = {
    address: typeof locInput.address === 'string' ? locInput.address.trim() : '',
    locality: typeof locInput.locality === 'string' ? locInput.locality.trim() : '',
    landmark: typeof locInput.landmark === 'string' ? locInput.landmark.trim() : '',
  };

  if (typeof locInput.lat === 'number' && Number.isFinite(locInput.lat)) {
    location.lat = locInput.lat;
  }
  if (typeof locInput.lng === 'number' && Number.isFinite(locInput.lng)) {
    location.lng = locInput.lng;
  }

  const impactInput = payload.impactAssessment || {};
  const situationIndicator = SEVERITY_LEVELS.includes(impactInput.situationIndicator)
    ? impactInput.situationIndicator
    : SEVERITY_LEVELS.includes(payload.priority)
    ? payload.priority
    : 'moderate';

  const impactAssessment = {
    lifeThreatening:
      typeof impactInput.lifeThreatening === 'string'
        ? impactInput.lifeThreatening.trim().slice(0, 40)
        : '0',
    injured:
      typeof impactInput.injured === 'string'
        ? impactInput.injured.trim().slice(0, 40)
        : '0',
    evacuation:
      typeof impactInput.evacuation === 'string'
        ? impactInput.evacuation.trim().slice(0, 40)
        : '0',
    situationIndicator,
  };

  const priority = SEVERITY_LEVELS.includes(payload.priority)
    ? payload.priority
    : situationIndicator;

  const resources = Array.isArray(payload.resources)
    ? payload.resources.slice(0, 20).map((r) => ({
        category: RESOURCE_CATEGORIES.includes(r?.category) ? r.category : 'other',
        itemName: typeof r?.itemName === 'string' ? r.itemName.trim().slice(0, 120) : '',
        quantity: Number(r?.quantity ?? r?.requested ?? 1),
        unit: typeof r?.unit === 'string' && r.unit.trim() ? r.unit.trim().slice(0, 30) : 'units',
        urgency: URGENCY_LEVELS.includes(r?.urgency) ? r.urgency : 'immediately',
        details: typeof r?.details === 'string' ? r.details.trim().slice(0, 300) : '',
      }))
    : [];

  const evidence = Array.isArray(payload.evidence)
    ? payload.evidence
        .filter((e) => typeof e === 'string' && e.trim().length > 0)
        .slice(0, 10)
        .map((e) => e.trim().slice(0, 500))
    : [];

  return {
    disasterType: payload.disasterType,
    title: typeof payload.title === 'string' ? payload.title.trim().slice(0, 200) : '',
    description:
      typeof payload.description === 'string' ? payload.description.trim().slice(0, 2000) : '',
    location,
    impactAssessment,
    priority,
    resources,
    evidence,
  };
}

async function createReport(payload, user = null) {
  const safePayload = pickCreateReportPayload(payload);
  const reportId = generateId('RL-INC');
  const now = new Date().toISOString();

  const actorId = user ? user.id : null;
  const actorName = user ? user.name : 'Guest Reporter';
  const actorRole = user ? user.role : 'guest';

  const assistanceDocs = [];
  const resources = safePayload.resources.map((r) => {
    const qty = Number(r.quantity);
    const rrId = generateId('RR');
    const resourceObj = {
      id: rrId,
      incidentId: reportId,
      category: r.category,
      itemName: r.itemName,
      quantity: qty,
      unit: r.unit,
      urgency: r.urgency,
      details: r.details,
      requested: qty,
      allocated: 0,
      dispatched: 0,
      delivered: 0,
      status: 'submitted',
    };

    // Assistance requests remain an authenticated workflow
    if (user && user.id) {
      assistanceDocs.push(
        createAssistanceRequestRecord({
          id: generateId('REQ'),
          incidentId: reportId,
          requestedBy: user.id,
          category: resourceObj.category,
          itemName: resourceObj.itemName,
          quantity: qty,
          unit: resourceObj.unit,
          urgency: resourceObj.urgency,
          location: `${safePayload.location.address}, ${safePayload.location.locality}`.trim(),
          details: resourceObj.details,
          status: 'submitted',
          createdAt: now,
        })
      );
    }

    return resourceObj;
  });

  const locality = safePayload.location.locality || 'Affected Zone';
  const reportData = createDisasterReportRecord({
    id: reportId,
    disasterType: safePayload.disasterType,
    title:
      safePayload.title ||
      `${(safePayload.disasterType || 'disaster').toUpperCase()} Emergency Report at ${locality}`,
    description: safePayload.description,
    location: safePayload.location,
    impactAssessment: safePayload.impactAssessment,
    reportedBy: actorId,
    submittedAt: now,
    updatedAt: now,
    status: 'submitted',
    priority: safePayload.priority,
    verificationStatus: 'pending',
    evidence: safePayload.evidence,
    resources,
    auditLog: [
      {
        id: generateId('AL'),
        action: 'Incident Reported',
        actorId,
        actorName,
        actorRole,
        timestamp: now,
        details: user
          ? `Report submitted via ${user.role} portal`
          : 'Report submitted via public emergency form',
      },
    ],
  });

  await addGenerativeTriage(reportData);

  const session = await mongoose.startSession();
  let createdReport;
  try {
    await session.withTransaction(async () => {
      const [reportDoc] = await DisasterReport.create([reportData], { session });
      createdReport = reportDoc;

      if (assistanceDocs.length > 0) {
        await AssistanceRequest.insertMany(assistanceDocs, { session });
      }

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: 'Incident Created',
            actorId,
            actorName,
            actorRole,
            timestamp: now,
            details: `Incident ${reportData.id} filed for ${reportData.location.locality}`,
            entityId: reportData.id,
            entityType: 'incident',
          }),
        ],
        { session }
      );

      await createNotification(
        {
          targetRole: ROLES.AUTHORITY,
          title: `New ${reportData.priority.toUpperCase()} Disaster Report`,
          message: `${reportData.title} (${reportData.location.locality}) submitted by ${actorName}.`,
          type: 'alert',
          priority: reportData.priority === 'critical' ? 'critical' : 'high',
          entityId: reportData.id,
          entityType: 'incident',
        },
        user || { id: 'GUEST' },
        session
      );
    });
  } finally {
    await session.endSession();
  }

  return cleanDoc(createdReport);
}

async function getReports(filters = {}, user) {
  const query = {};

  if (user.role === ROLES.VICTIM) {
    query.reportedBy = user.id;
  }

  if (filters.severity && filters.severity !== 'all') {
    query.priority = filters.severity;
  }
  if (filters.verificationStatus && filters.verificationStatus !== 'all') {
    query.verificationStatus = filters.verificationStatus;
  }
  if (filters.status && filters.status !== 'all') {
    query.status = filters.status;
  }
  if (filters.search) {
    const safeRegex = new RegExp(escapeRegex(String(filters.search)), 'i');
    query.$or = [
      { id: safeRegex },
      { title: safeRegex },
      { 'location.locality': safeRegex },
    ];
  }

  const docs = await DisasterReport.find(query).sort({ submittedAt: -1 }).lean();
  return cleanDocs(docs);
}

async function getReportById(id, user) {
  const report = await DisasterReport.findOne({ id }).lean();
  if (!report) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  if (user.role === ROLES.VICTIM && report.reportedBy !== user.id) {
    throw new ApiError(403, 'You are not authorized to view another user’s disaster report.');
  }

  return cleanDoc(report);
}

async function updateReport(id, updates, user) {
  const existing = await DisasterReport.findOne({ id }).lean();
  if (!existing) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  const now = new Date().toISOString();

  if (user.role === ROLES.VICTIM) {
    if (existing.reportedBy !== user.id) {
      throw new ApiError(403, 'You cannot update another user’s disaster report.');
    }
    if (existing.verificationStatus === 'verified') {
      throw new ApiError(403, 'Verified reports can only be modified by authorities.');
    }

    const victimPatch = { updatedAt: now };
    if (typeof updates.title === 'string' && updates.title.trim()) {
      victimPatch.title = updates.title.trim().slice(0, 200);
    }
    if (typeof updates.description === 'string') {
      victimPatch.description = updates.description.trim().slice(0, 2000);
    }
    if (updates.location && typeof updates.location === 'object') {
      const nextLoc = { ...existing.location };
      if (typeof updates.location.address === 'string' && updates.location.address.trim()) {
        nextLoc.address = updates.location.address.trim();
      }
      if (typeof updates.location.locality === 'string' && updates.location.locality.trim()) {
        nextLoc.locality = updates.location.locality.trim();
      }
      if (typeof updates.location.landmark === 'string') {
        nextLoc.landmark = updates.location.landmark.trim();
      }
      if (typeof updates.location.lat === 'number' && Number.isFinite(updates.location.lat)) {
        nextLoc.lat = updates.location.lat;
      }
      if (typeof updates.location.lng === 'number' && Number.isFinite(updates.location.lng)) {
        nextLoc.lng = updates.location.lng;
      }
      victimPatch.location = nextLoc;
    }

    const updated = await DisasterReport.findOneAndUpdate(
      { id },
      { $set: victimPatch },
      { returnDocument: 'after' }
    ).lean();
    return cleanDoc(updated);
  }

  if (user.role !== ROLES.AUTHORITY) {
    throw new ApiError(403, 'Only authorities can triage or update disaster reports.');
  }

  if (updates.status && !INCIDENT_STATUSES.includes(updates.status)) {
    throw new ApiError(400, `Invalid incident status '${updates.status}'.`);
  }
  if (updates.priority && !SEVERITY_LEVELS.includes(updates.priority)) {
    throw new ApiError(400, `Invalid priority '${updates.priority}'.`);
  }
  if (updates.verificationStatus && !VERIFICATION_STATUSES.includes(updates.verificationStatus)) {
    throw new ApiError(400, `Invalid verificationStatus '${updates.verificationStatus}'.`);
  }

  let nextStatus = updates.status || existing.status;
  if (updates.verificationStatus === 'verified' && !updates.status && existing.status === 'submitted') {
    nextStatus = 'verified';
  }
  if (updates.verificationStatus === 'rejected' && !updates.status) {
    nextStatus = 'rejected';
  }

  const nextVerification = updates.verificationStatus || existing.verificationStatus;
  const actionLabel = updates.verificationStatus
    ? `Verification: ${updates.verificationStatus.toUpperCase()}`
    : updates.assignedTeam
    ? `Volunteer Unit Deployed: ${updates.assignedTeam}`
    : `Report Updated (${nextStatus})`;

  const auditItem = {
    id: generateId('AL'),
    action: actionLabel,
    actorId: user.id,
    actorName: user.name,
    actorRole: user.role,
    timestamp: now,
    details:
      updates.details ||
      `Status: ${nextStatus}, Verification: ${nextVerification}`,
  };

  const setPatch = {
    status: nextStatus,
    updatedAt: now,
  };
  if (updates.priority) setPatch.priority = updates.priority;
  if (updates.verificationStatus) setPatch.verificationStatus = updates.verificationStatus;
  if (updates.assignedTeam !== undefined) setPatch.assignedTeam = updates.assignedTeam;
  if (Array.isArray(updates.resources)) setPatch.resources = updates.resources;

  const updated = await DisasterReport.findOneAndUpdate(
    { id },
    {
      $set: setPatch,
      $push: { auditLog: auditItem },
    },
    { returnDocument: 'after' }
  ).lean();

  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: actionLabel,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: `Incident ${id} updated by ${user.name}`,
      entityId: id,
      entityType: 'incident',
    })
  );

  // Only notify the reporting victim if this was a signed-in submission (never broadcast to all victims)
  if (existing.reportedBy) {
    await createNotification(
      {
        recipientId: existing.reportedBy,
        targetRole: ROLES.VICTIM,
        title: `Incident ${id} Status Updated`,
        message: `Your emergency report "${existing.title}" is now ${nextStatus.replace(/_/g, ' ')}.`,
        type: 'request',
        priority: 'high',
        entityId: id,
        entityType: 'incident',
      },
      user
    );
  }

  return cleanDoc(updated);
}

async function addReportNote(id, noteText, user) {
  const now = new Date().toISOString();
  const noteObj = {
    id: generateId('NOTE'),
    authorId: user.id,
    authorName: user.name,
    note: noteText.trim(),
    createdAt: now,
  };

  const updated = await DisasterReport.findOneAndUpdate(
    { id },
    {
      $push: { notes: noteObj },
      $set: { updatedAt: now },
    },
    { returnDocument: 'after' }
  ).lean();

  if (!updated) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  return cleanDoc(updated);
}

async function deleteReport(id, user) {
  if (user.role !== ROLES.AUTHORITY) {
    throw new ApiError(403, 'Only authorized authority personnel can delete disaster reports.');
  }

  const removed = await DisasterReport.findOneAndDelete({ id }).lean();
  if (!removed) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Incident Deleted',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Deleted disaster report ${id} (${removed.title})`,
      entityId: id,
      entityType: 'incident',
    })
  );

  return cleanDoc(removed);
}

module.exports = {
  pickCreateReportPayload,
  createReport,
  getReports,
  getReportById,
  updateReport,
  addReportNote,
  deleteReport,
};
