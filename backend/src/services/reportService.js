const { store } = require('../models/store');
const { createDisasterReportRecord } = require('../models/DisasterReport.model');
const { createAssistanceRequestRecord } = require('../models/AssistanceRequest.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');

function createReport(payload, user) {
  const reportId = generateId('RL-INC');
  const now = new Date().toISOString();

  const resources = Array.isArray(payload.resources)
    ? payload.resources.map((r, idx) => {
        const qty = Number(r.quantity ?? r.requested ?? 1);
        const rrId = `RR-${Date.now()}-${idx}`;
        const resourceObj = {
          id: rrId,
          incidentId: reportId,
          category: r.category || 'other',
          itemName: r.itemName,
          quantity: qty,
          unit: r.unit || 'units',
          urgency: r.urgency || 'immediately',
          details: r.details || '',
          requested: qty,
          allocated: 0,
          dispatched: 0,
          delivered: 0,
          status: 'submitted',
        };

        // Also register as an AssistanceRequest entry so /api/requests stays in sync
        store.assistanceRequests.unshift(
          createAssistanceRequestRecord({
            id: generateId('REQ'),
            incidentId: reportId,
            requestedBy: user.id,
            category: resourceObj.category,
            itemName: resourceObj.itemName,
            quantity: qty,
            unit: resourceObj.unit,
            urgency: resourceObj.urgency,
            location: `${payload.location?.address || ''}, ${payload.location?.locality || ''}`.trim(),
            details: resourceObj.details,
            status: 'submitted',
            createdAt: now,
          })
        );

        return resourceObj;
      })
    : [];

  const locality = payload.location?.locality || 'Affected Zone';
  const report = createDisasterReportRecord({
    id: reportId,
    disasterType: payload.disasterType,
    title:
      payload.title?.trim() ||
      `${(payload.disasterType || 'disaster').toUpperCase()} Emergency Report at ${locality}`,
    description: payload.description || '',
    location: payload.location,
    impactAssessment: payload.impactAssessment,
    reportedBy: user.id,
    submittedAt: now,
    updatedAt: now,
    status: 'submitted',
    priority: payload.priority || payload.impactAssessment?.situationIndicator || 'moderate',
    verificationStatus: 'pending',
    resources,
    auditLog: [
      {
        id: generateId('AL'),
        action: 'Incident Reported',
        actorId: user.id,
        actorName: user.name,
        actorRole: user.role,
        timestamp: now,
        details: `Report submitted via ${user.role} portal`,
      },
    ],
  });

  store.disasterReports.unshift(report);

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Incident Created',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: `Incident ${report.id} filed for ${report.location.locality}`,
      entityId: report.id,
      entityType: 'incident',
    })
  );

  createNotification(
    {
      targetRole: ROLES.AUTHORITY,
      title: `New ${report.priority.toUpperCase()} Disaster Report`,
      message: `${report.title} (${report.location.locality}) submitted by ${user.name}.`,
      type: 'alert',
      priority: report.priority === 'critical' ? 'critical' : 'high',
      entityId: report.id,
      entityType: 'incident',
    },
    user
  );

  return report;
}

function getReports(filters = {}, user) {
  let reports = store.disasterReports;

  if (user.role === ROLES.VICTIM) {
    reports = reports.filter((r) => r.reportedBy === user.id);
  }

  if (filters.severity && filters.severity !== 'all') {
    reports = reports.filter((r) => r.priority === filters.severity);
  }
  if (filters.verificationStatus && filters.verificationStatus !== 'all') {
    reports = reports.filter((r) => r.verificationStatus === filters.verificationStatus);
  }
  if (filters.status && filters.status !== 'all') {
    reports = reports.filter((r) => r.status === filters.status);
  }
  if (filters.search) {
    const q = filters.search.toLowerCase();
    reports = reports.filter(
      (r) =>
        r.id.toLowerCase().includes(q) ||
        r.title.toLowerCase().includes(q) ||
        r.location.locality.toLowerCase().includes(q)
    );
  }

  return reports;
}

function getReportById(id, user) {
  const report = store.disasterReports.find((r) => r.id === id);
  if (!report) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  if (user.role === ROLES.VICTIM && report.reportedBy !== user.id) {
    throw new ApiError(403, 'You are not authorized to view another user’s disaster report.');
  }

  return report;
}

function updateReport(id, updates, user) {
  const idx = store.disasterReports.findIndex((r) => r.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  const existing = store.disasterReports[idx];
  const now = new Date().toISOString();

  if (user.role === ROLES.VICTIM) {
    if (existing.reportedBy !== user.id) {
      throw new ApiError(403, 'You cannot update another user’s disaster report.');
    }
    if (existing.verificationStatus === 'verified') {
      throw new ApiError(403, 'Verified reports can only be modified by authorities.');
    }
    const updated = {
      ...existing,
      title: updates.title ?? existing.title,
      description: updates.description ?? existing.description,
      location: updates.location ? { ...existing.location, ...updates.location } : existing.location,
      updatedAt: now,
    };
    store.disasterReports[idx] = updated;
    return updated;
  }

  if (user.role !== ROLES.AUTHORITY) {
    throw new ApiError(403, 'Only authorities can triage or update disaster reports.');
  }

  const updated = {
    ...existing,
    ...(updates.status ? { status: updates.status } : {}),
    ...(updates.priority ? { priority: updates.priority } : {}),
    ...(updates.verificationStatus ? { verificationStatus: updates.verificationStatus } : {}),
    ...(updates.assignedTeam !== undefined ? { assignedTeam: updates.assignedTeam } : {}),
    ...(updates.resources ? { resources: updates.resources } : {}),
    updatedAt: now,
  };

  if (updates.verificationStatus === 'verified' && !updates.status && existing.status === 'submitted') {
    updated.status = 'verified';
  }
  if (updates.verificationStatus === 'rejected' && !updates.status) {
    updated.status = 'rejected';
  }

  const actionLabel = updates.verificationStatus
    ? `Verification: ${updates.verificationStatus.toUpperCase()}`
    : updates.assignedTeam
    ? `Volunteer Unit Deployed: ${updates.assignedTeam}`
    : `Report Updated (${updated.status})`;

  updated.auditLog = [
    ...(existing.auditLog || []),
    {
      id: generateId('AL'),
      action: actionLabel,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: updates.details || `Status: ${updated.status}, Verification: ${updated.verificationStatus}`,
    },
  ];

  store.disasterReports[idx] = updated;

  store.auditLogs.unshift(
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

  createNotification(
    {
      recipientId: existing.reportedBy,
      targetRole: ROLES.VICTIM,
      title: `Incident ${id} Status Updated`,
      message: `Your emergency report "${existing.title}" is now ${updated.status.replace(/_/g, ' ')}.`,
      type: 'request',
      priority: 'high',
      entityId: id,
      entityType: 'incident',
    },
    user
  );

  return updated;
}

function addReportNote(id, noteText, user) {
  const idx = store.disasterReports.findIndex((r) => r.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  const now = new Date().toISOString();
  const noteObj = {
    id: generateId('NOTE'),
    authorId: user.id,
    authorName: user.name,
    note: noteText.trim(),
    createdAt: now,
  };

  const existing = store.disasterReports[idx];
  const updated = {
    ...existing,
    notes: [...(existing.notes || []), noteObj],
    updatedAt: now,
  };
  store.disasterReports[idx] = updated;

  return updated;
}

function deleteReport(id, user) {
  if (user.role !== ROLES.AUTHORITY) {
    throw new ApiError(403, 'Only authorized authority personnel can delete disaster reports.');
  }

  const idx = store.disasterReports.findIndex((r) => r.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Disaster report '${id}' not found.`);
  }

  const [removed] = store.disasterReports.splice(idx, 1);

  store.auditLogs.unshift(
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

  return removed;
}

module.exports = {
  createReport,
  getReports,
  getReportById,
  updateReport,
  addReportNote,
  deleteReport,
};
