const mongoose = require('mongoose');
const {
  Assignment,
  VolunteerProfile,
  User,
  DisasterReport,
  AssistanceRequest,
  AuditLog,
} = require('../models');
const {
  createAssignmentRecord,
  ASSIGNMENT_STATUSES,
} = require('../models/Assignment.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const { cleanDoc, cleanDocs } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');

async function ownsAssignment(assignment, user) {
  if (assignment.volunteerId === user.id) return true;
  const profileMatch = await VolunteerProfile.exists({
    userId: user.id,
    id: assignment.volunteerId,
  });
  return Boolean(profileMatch);
}

async function createAssignment(payload, user) {
  const volunteer = await VolunteerProfile.findOne({
    $or: [{ id: payload.volunteerId }, { userId: payload.volunteerId }],
  }).lean();

  if (!volunteer) {
    throw new ApiError(404, `Volunteer '${payload.volunteerId}' not found.`);
  }

  const activeAccount = await User.exists({
    id: volunteer.userId,
    role: ROLES.VOLUNTEER,
  });
  if (!activeAccount) {
    throw new ApiError(400, 'Selected volunteer has no active login account.');
  }

  const incident = await DisasterReport.findOne({ id: payload.incidentId }).lean();
  if (!incident) {
    throw new ApiError(404, `Disaster report '${payload.incidentId}' not found.`);
  }

  if (payload.requestId) {
    const reqDoc = await AssistanceRequest.findOne({ id: payload.requestId }).lean();
    if (!reqDoc) {
      throw new ApiError(404, `Assistance request '${payload.requestId}' not found.`);
    }
    if (reqDoc.incidentId && reqDoc.incidentId !== incident.id) {
      throw new ApiError(
        400,
        `Assistance request '${payload.requestId}' belongs to incident '${reqDoc.incidentId}', not '${incident.id}'.`
      );
    }
  }

  const now = new Date().toISOString();
  const assignmentData = createAssignmentRecord({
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
    assignedDate: now,
    updatedAt: now,
  });

  const session = await mongoose.startSession();
  let createdAssignment;
  try {
    await session.withTransaction(async () => {
      const [doc] = await Assignment.create([assignmentData], { session });
      createdAssignment = doc;

      const incStatus = [
        'submitted',
        'under_review',
        'verified',
        'resources_allocated',
      ].includes(incident.status)
        ? 'dispatched'
        : incident.status;

      await DisasterReport.findOneAndUpdate(
        { id: incident.id },
        {
          $set: {
            assignedTeam: volunteer.name,
            status: incStatus,
            updatedAt: now,
          },
        },
        { session }
      );

      await VolunteerProfile.findOneAndUpdate(
        { id: volunteer.id },
        {
          $addToSet: { assignments: assignmentData.id },
          $set: { updatedAt: now },
        },
        { session }
      );

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: 'Assignment Issued',
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            timestamp: now,
            details: `Assignment ${assignmentData.id} created for ${volunteer.name} (${incident.id})`,
            entityId: assignmentData.id,
            entityType: 'assignment',
          }),
        ],
        { session }
      );

      await createNotification(
        {
          recipientId: volunteer.userId || volunteer.id,
          targetRole: ROLES.VOLUNTEER,
          title: `New Assignment: ${assignmentData.taskCategory}`,
          message: `${assignmentData.taskObjective} (${assignmentData.area})`,
          type: 'assignment',
          priority: assignmentData.urgency === 'critical' ? 'critical' : 'high',
          entityId: assignmentData.id,
          entityType: 'assignment',
        },
        user,
        session
      );
    });
  } finally {
    await session.endSession();
  }

  return cleanDoc(createdAssignment);
}

async function getAssignments(filters = {}, user) {
  const query = {};

  if (user.role === ROLES.VOLUNTEER) {
    const profiles = await VolunteerProfile.find({ userId: user.id })
      .select('id')
      .lean();
    const volunteerIds = [user.id, ...profiles.map((p) => p.id)];
    query.volunteerId = { $in: volunteerIds };
  }

  if (filters.status && filters.status !== 'all') {
    query.status = filters.status;
  }
  if (filters.incidentId) {
    query.incidentId = filters.incidentId;
  }
  if (filters.volunteerId && user.role === ROLES.AUTHORITY) {
    query.volunteerId = filters.volunteerId;
  }

  const docs = await Assignment.find(query).sort({ assignedDate: -1 }).lean();
  return cleanDocs(docs);
}

async function getAssignmentById(id, user) {
  const assignment = await Assignment.findOne({ id }).lean();
  if (!assignment) {
    throw new ApiError(404, `Assignment '${id}' not found.`);
  }
  if (user.role === ROLES.VOLUNTEER && !(await ownsAssignment(assignment, user))) {
    throw new ApiError(403, 'You are not authorized to view this assignment.');
  }
  return cleanDoc(assignment);
}

async function updateAssignmentStatus(id, payload, user) {
  const existing = await Assignment.findOne({ id }).lean();
  if (!existing) {
    throw new ApiError(404, `Assignment '${id}' not found.`);
  }

  if (user.role === ROLES.VOLUNTEER && !(await ownsAssignment(existing, user))) {
    throw new ApiError(403, 'You can only update your own assigned tasks.');
  }

  const nextStatus = payload.status;
  if (!ASSIGNMENT_STATUSES.includes(nextStatus)) {
    throw new ApiError(400, `Invalid assignment status '${nextStatus}'.`);
  }

  const deliveredUnits = Number(payload.deliveredUnits || 0);
  if (!Number.isFinite(deliveredUnits) || deliveredUnits < 0) {
    throw new ApiError(400, 'deliveredUnits cannot be negative.');
  }

  const now = new Date().toISOString();
  const patch = {
    status: nextStatus,
    progressNotes: payload.progressNotes ?? existing.progressNotes,
    updatedAt: now,
  };
  if (nextStatus === 'completed') {
    patch.completedAt = now;
  }

  const session = await mongoose.startSession();
  let updatedAssignment;
  let updatedIncident = null;

  try {
    await session.withTransaction(async () => {
      updatedAssignment = await Assignment.findOneAndUpdate(
        { id },
        { $set: patch },
        { returnDocument: 'after', session }
      ).lean();

      if (
        (nextStatus === 'completed' || nextStatus === 'partially_completed') &&
        existing.incidentId
      ) {
        const inc = await DisasterReport.findOne({ id: existing.incidentId }).session(session);
        if (inc) {
          const delta = deliveredUnits > 0 ? deliveredUnits : 0;
          if (delta > 0) {
            inc.resources = inc.resources.map((r) => {
              const plain = typeof r.toObject === 'function' ? r.toObject() : r;
              if (plain.category === 'water' || plain.category === 'food') {
                const newDelivered = Math.min(plain.requested, plain.delivered + delta);
                return {
                  ...plain,
                  delivered: newDelivered,
                  status: newDelivered >= plain.requested ? 'delivered' : 'partially_delivered',
                };
              }
              return plain;
            });
          }

          const allDelivered =
            inc.resources.length > 0 &&
            inc.resources.every((r) => r.delivered >= r.requested);
          inc.status = allDelivered
            ? 'delivered'
            : delta > 0
            ? 'partially_delivered'
            : inc.status;
          inc.updatedAt = now;
          await inc.save({ session });
          updatedIncident = cleanDoc(inc);
        }

        if (existing.requestId && deliveredUnits > 0) {
          const reqDoc = await AssistanceRequest.findOne({ id: existing.requestId }).session(session);
          if (reqDoc) {
            const newDelivered = Math.min(reqDoc.requested, reqDoc.delivered + deliveredUnits);
            reqDoc.delivered = newDelivered;
            reqDoc.status = newDelivered >= reqDoc.requested ? 'delivered' : 'partially_delivered';
            reqDoc.updatedAt = now;
            reqDoc.timeline.push({
              status: reqDoc.status,
              timestamp: now,
              note: `Field delivery update from assignment ${id}`,
            });
            await reqDoc.save({ session });
          }
        }
      }

      const actionText =
        nextStatus === 'unsafe'
          ? 'Task Flagged Unsafe'
          : `Task Status: ${nextStatus.toUpperCase()}`;

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: actionText,
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            timestamp: now,
            details: `Assignment ${id} updated to ${nextStatus}. ${updatedAssignment.progressNotes || ''}`.trim(),
            entityId: id,
            entityType: 'assignment',
          }),
        ],
        { session }
      );

      await createNotification(
        {
          targetRole: ROLES.AUTHORITY,
          title:
            nextStatus === 'unsafe'
              ? `HAZARD ALERT: Assignment ${id}`
              : `Assignment ${id} ${nextStatus}`,
          message: `${user.name} marked assignment ${id} as ${nextStatus.replace(/_/g, ' ')}.`,
          type: nextStatus === 'unsafe' ? 'alert' : 'assignment',
          priority: nextStatus === 'unsafe' ? 'critical' : 'medium',
          entityId: id,
          entityType: 'assignment',
        },
        user,
        session
      );
    });
  } finally {
    await session.endSession();
  }

  return { assignment: cleanDoc(updatedAssignment), updatedIncident };
}

module.exports = {
  createAssignment,
  getAssignments,
  getAssignmentById,
  updateAssignmentStatus,
};
