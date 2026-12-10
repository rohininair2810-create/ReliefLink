const mongoose = require('mongoose');
const { applyCleanJsonTransform } = require('../utils/modelHelpers');

const ASSIGNMENT_STATUSES = [
  'pending',
  'accepted',
  'in_progress',
  'partially_completed',
  'completed',
  'declined',
  'unsafe',
];

const assignmentSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  incidentId: { type: String, required: true, index: true },
  requestId: { type: String, index: true },
  volunteerId: { type: String, required: true, index: true },
  assignedBy: { type: String },
  taskCategory: { type: String, required: true },
  area: { type: String, required: true },
  urgency: {
    type: String,
    enum: ['critical', 'severe', 'moderate', 'low', 'unknown'],
    default: 'moderate',
  },
  requiredSkills: { type: [String], default: [] },
  assignedDate: { type: Date, default: Date.now },
  status: { type: String, enum: ASSIGNMENT_STATUSES, default: 'pending' },
  taskObjective: { type: String, required: true },
  safetyInstructions: {
    type: String,
    default: 'Follow standard disaster response safety protocols.',
  },
  authorityInstructions: {
    type: String,
    default: 'Report to sector lead upon arrival.',
  },
  equipment: { type: [String], default: [] },
  progressNotes: { type: String, default: '' },
  teamInfo: { type: String, default: '' },
  completedAt: { type: Date },
  updatedAt: { type: Date, default: Date.now },
};

const assignmentSchema = applyCleanJsonTransform(
  new mongoose.Schema(assignmentSchemaDefinition, { collection: 'assignments' })
);

const Assignment =
  mongoose.models.Assignment || mongoose.model('Assignment', assignmentSchema);

function createAssignmentRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    incidentId: data.incidentId,
    requestId: data.requestId || undefined,
    volunteerId: data.volunteerId,
    assignedBy: data.assignedBy || undefined,
    taskCategory: data.taskCategory,
    area: data.area,
    urgency: data.urgency || 'moderate',
    requiredSkills: Array.isArray(data.requiredSkills) ? data.requiredSkills : [],
    assignedDate: data.assignedDate || now,
    status: data.status || 'pending',
    taskObjective: data.taskObjective,
    safetyInstructions:
      data.safetyInstructions || 'Follow standard disaster response safety protocols.',
    authorityInstructions:
      data.authorityInstructions || 'Report to sector lead upon arrival.',
    equipment: Array.isArray(data.equipment)
      ? data.equipment
      : ['High-Vis Vest', 'First Aid Kit'],
    progressNotes: data.progressNotes || '',
    teamInfo: data.teamInfo || 'Relief Field Team',
    completedAt: data.completedAt || undefined,
    updatedAt: data.updatedAt || now,
  };
}

module.exports = {
  Assignment,
  ASSIGNMENT_STATUSES,
  assignmentSchemaDefinition,
  createAssignmentRecord,
};
