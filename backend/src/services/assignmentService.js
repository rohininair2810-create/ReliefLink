const { store } = require('../models/store');
const { createAssignmentRecord, ASSIGNMENT_STATUSES } = require('../models/Assignment.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');

// Integration fix: resolve assignment ownership through the authenticated account.
function ownsAssignment(assignment, user) {
  return assignment.volunteerId === user.id || store.volunteerProfiles.some(
    (v) => v.userId === user.id && v.id === assignment.volunteerId
  );
}

function createAssignment(payload, user) {
  const volunteer = store.volunteerProfiles.find(
    (v) => v.id === payload.volunteerId || v.userId === payload.volunteerId
  );
  if (!volunteer) {
    throw new ApiError(404, `Volunteer '${payload.volunteerId}' not found.`);
  }

  if (!store.users.some((u) => u.id === volunteer.userId && u.role === ROLES.VOLUNTEER)) {
    throw new ApiError(400, 'Selected volunteer has no active login account.');
  }

  const incident = store.disasterReports.find((r) => r.id === payload.incidentId);
  if (!incident) {
    throw new ApiError(404, `Disaster report '${payload.incidentId}' not found.`);
  }

  const assignment = createAssignmentRecord({
    id: generateId('ASN'),
    incidentId: incident.id,
    requestId: payload.requestId,
    volunteerId: volunteer.id,
    assignedBy: user.id,
    taskCategory: payload.taskCategory,
    area: payload.area || volunteer.serviceArea || incident.location.locality,
    urgency: payload.urgency || incident.priority || 'critical',
    requiredSkills: payload.requiredSkills || volunteer.skills,
    taskObjective: payload.taskObjective,
    safetyInstructions: payload.safetyInstructions,
    authorityInstructions:
      payload.authorityInstructions ||
      `Report to Sector Chief at ${volunteer.serviceArea || incident.location.locality} command tent.`,
    equipment: payload.equipment || ['High-Vis Vest', 'Water Boots', 'Two-Way Radio'],
    teamInfo: payload.teamInfo || `Unit ${volunteer.serviceArea} Relief`,
  });

  store.assignments.unshift(assignment);
  // Link the dispatch to the incident without claiming resources were delivered.
  incident.assignedTeam = volunteer.name;
  if (['submitted', 'under_review', 'verified', 'resources_allocated'].includes(incident.status)) {
    incident.status = 'dispatched';
  }
  incident.updatedAt = new Date().toISOString();

  if (!volunteer.assignments.includes(assignment.id)) {
    volunteer.assignments.push(assignment.id);
    volunteer.updatedAt = new Date().toISOString();
  }

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Assignment Issued',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Assignment ${assignment.id} created for ${volunteer.name} (${incident.id})`,
      entityId: assignment.id,
      entityType: 'assignment',
    })
  );

  createNotification(
    {
      recipientId: volunteer.userId || volunteer.id,
      targetRole: ROLES.VOLUNTEER,
      title: `New Assignment: ${assignment.taskCategory}`,
      message: `${assignment.taskObjective} (${assignment.area})`,
      type: 'assignment',
      priority: assignment.urgency === 'critical' ? 'critical' : 'high',
      entityId: assignment.id,
      entityType: 'assignment',
    },
    user
  );

  return assignment;
}

function getAssignments(filters = {}, user) {
  let list = store.assignments;

  if (user.role === ROLES.VOLUNTEER) {
    list = list.filter((a) => ownsAssignment(a, user));
  }
  if (filters.status && filters.status !== 'all') {
    list = list.filter((a) => a.status === filters.status);
  }
  if (filters.incidentId) {
    list = list.filter((a) => a.incidentId === filters.incidentId);
  }
  if (filters.volunteerId && user.role === ROLES.AUTHORITY) {
    list = list.filter((a) => a.volunteerId === filters.volunteerId);
  }

  return list;
}

function getAssignmentById(id, user) {
  const assignment = store.assignments.find((a) => a.id === id);
  if (!assignment) {
    throw new ApiError(404, `Assignment '${id}' not found.`);
  }
  if (user.role === ROLES.VOLUNTEER && !ownsAssignment(assignment, user)) {
    throw new ApiError(403, 'You are not authorized to view this assignment.');
  }
  return assignment;
}

function updateAssignmentStatus(id, payload, user) {
  const idx = store.assignments.findIndex((a) => a.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Assignment '${id}' not found.`);
  }

  const existing = store.assignments[idx];
  if (user.role === ROLES.VOLUNTEER && !ownsAssignment(existing, user)) {
    throw new ApiError(403, 'You can only update your own assigned tasks.');
  }

  const nextStatus = payload.status;
  if (!ASSIGNMENT_STATUSES.includes(nextStatus)) {
    throw new ApiError(400, `Invalid assignment status '${nextStatus}'.`);
  }

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    status: nextStatus,
    progressNotes: payload.progressNotes ?? existing.progressNotes,
    completedAt: nextStatus === 'completed' ? now : existing.completedAt,
    updatedAt: now,
  };

  store.assignments[idx] = updated;

  // Update linked incident resource delivery progress if deliveredUnits provided or completed/partially_completed
  const deliveredUnits = Number(payload.deliveredUnits || 0);
  let updatedIncident = null;
  if (
    (nextStatus === 'completed' || nextStatus === 'partially_completed') &&
    existing.incidentId
  ) {
    const incIdx = store.disasterReports.findIndex((r) => r.id === existing.incidentId);
    if (incIdx !== -1) {
      const inc = store.disasterReports[incIdx];
      const delta = deliveredUnits > 0 ? deliveredUnits : 0;
      const updatedResources = inc.resources.map((r) => {
        if (delta > 0 && (r.category === 'water' || r.category === 'food')) {
          const newDelivered = Math.min(r.requested, r.delivered + delta);
          return {
            ...r,
            delivered: newDelivered,
            status: newDelivered >= r.requested ? 'delivered' : 'partially_delivered',
          };
        }
        return r;
      });
      const allDelivered =
        updatedResources.length > 0 && updatedResources.every((r) => r.delivered >= r.requested);
      updatedIncident = {
        ...inc,
        resources: updatedResources,
        status: allDelivered ? 'delivered' : delta > 0 ? 'partially_delivered' : inc.status,
        updatedAt: now,
      };
      store.disasterReports[incIdx] = updatedIncident;
    }
  }

  const actionText =
    nextStatus === 'unsafe' ? 'Task Flagged Unsafe' : `Task Status: ${nextStatus.toUpperCase()}`;

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: actionText,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: `Assignment ${id} updated to ${nextStatus}. ${updated.progressNotes || ''}`.trim(),
      entityId: id,
      entityType: 'assignment',
    })
  );

  createNotification(
    {
      targetRole: ROLES.AUTHORITY,
      title: nextStatus === 'unsafe' ? `HAZARD ALERT: Assignment ${id}` : `Assignment ${id} ${nextStatus}`,
      message: `${user.name} marked assignment ${id} as ${nextStatus.replace(/_/g, ' ')}.`,
      type: nextStatus === 'unsafe' ? 'alert' : 'assignment',
      priority: nextStatus === 'unsafe' ? 'critical' : 'medium',
      entityId: id,
      entityType: 'assignment',
    },
    user
  );

  return { assignment: updated, updatedIncident };
}

module.exports = {
  createAssignment,
  getAssignments,
  getAssignmentById,
  updateAssignmentStatus,
};
