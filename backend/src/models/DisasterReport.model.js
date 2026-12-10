const mongoose = require('mongoose');
const { applyCleanJsonTransform } = require('../utils/modelHelpers');

const DISASTER_TYPES = [
  'flood',
  'earthquake',
  'fire',
  'cyclone',
  'landslide',
  'industrial_accident',
  'other',
];
const INCIDENT_STATUSES = [
  'submitted',
  'under_review',
  'verified',
  'resources_allocated',
  'dispatched',
  'partially_delivered',
  'delivered',
  'closed',
  'rejected',
];
const SEVERITY_LEVELS = ['critical', 'severe', 'moderate', 'low', 'unknown'];
const VERIFICATION_STATUSES = ['pending', 'verified', 'rejected', 'unverified'];

const locationSchema = new mongoose.Schema(
  {
    address: { type: String, required: true, trim: true },
    locality: { type: String, required: true, trim: true },
    landmark: { type: String, default: '' },
    lat: { type: Number },
    lng: { type: Number },
  },
  { _id: false }
);

const impactAssessmentSchema = new mongoose.Schema(
  {
    lifeThreatening: { type: String, default: '0' },
    injured: { type: String, default: '0' },
    evacuation: { type: String, default: '0' },
    situationIndicator: { type: String, enum: SEVERITY_LEVELS, default: 'moderate' },
  },
  { _id: false }
);

const resourceSubSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    incidentId: { type: String, required: true },
    category: { type: String, required: true },
    itemName: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unit: { type: String, default: 'units' },
    urgency: { type: String, default: 'immediately' },
    details: { type: String, default: '' },
    requested: { type: Number, required: true },
    allocated: { type: Number, default: 0 },
    dispatched: { type: Number, default: 0 },
    delivered: { type: Number, default: 0 },
    status: { type: String, default: 'submitted' },
  },
  { _id: false }
);

const noteSubSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    authorId: { type: String, required: true },
    authorName: { type: String, required: true },
    note: { type: String, required: true },
    createdAt: { type: Date, default: Date.now },
  },
  { _id: false }
);

const incidentAuditSubSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    action: { type: String, required: true },
    actorId: { type: String, default: null },
    actorName: { type: String, required: true },
    actorRole: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    details: { type: String },
  },
  { _id: false }
);

const disasterReportSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  disasterType: { type: String, enum: DISASTER_TYPES, required: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  location: { type: locationSchema, required: true },
  impactAssessment: { type: impactAssessmentSchema, default: () => ({}) },
  reportedBy: { type: String, default: null, index: true },
  status: { type: String, enum: INCIDENT_STATUSES, default: 'submitted' },
  priority: { type: String, enum: SEVERITY_LEVELS, default: 'moderate' },
  verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'pending' },
  assignedTeam: { type: String },
  evidence: { type: [String], default: [] },
  relatedIncidents: { type: [String], default: [] },
  aiAssessment: { type: mongoose.Schema.Types.Mixed },
  resources: { type: [resourceSubSchema], default: [] },
  notes: { type: [noteSubSchema], default: [] },
  auditLog: { type: [incidentAuditSubSchema], default: [] },
  submittedAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

const disasterReportSchema = applyCleanJsonTransform(
  new mongoose.Schema(disasterReportSchemaDefinition, { collection: 'disasterReports' })
);

const DisasterReport =
  mongoose.models.DisasterReport ||
  mongoose.model('DisasterReport', disasterReportSchema);

function buildRuleBasedTriage(data, priority, now) {
  const reasons = ['Citizen emergency report submitted', 'Rule-based triage summary generated'];
  const missingInfo = ['Awaiting on-ground authority verification'];

  if (data.location?.lat === undefined || data.location?.lng === undefined) {
    missingInfo.push('GPS coordinates not provided');
  }
  if (data.impactAssessment?.lifeThreatening && data.impactAssessment.lifeThreatening !== '0') {
    reasons.push(`Reported life-threatening exposure: ${data.impactAssessment.lifeThreatening}`);
  }
  if (Array.isArray(data.resources) && data.resources.length > 0) {
    reasons.push(`${data.resources.length} relief resource item(s) requested`);
  }

  return {
    suggestedClassification: data.disasterType || 'other',
    preliminaryPriority: priority,
    confidence:
      data.location?.lat !== undefined && data.description && data.description.trim().length > 15
        ? 'medium'
        : 'low',
    reasons,
    missingInfo,
    recommendedAction:
      priority === 'critical'
        ? 'Escalate to district emergency desk for immediate verification and dispatch assessment.'
        : 'Review and verify via local relief camp or sector coordinator.',
    generatedAt: now,
    disclaimer:
      'Preliminary rule-based triage summary only. All verification and response decisions rest with authorised personnel.',
  };
}

function createDisasterReportRecord(data) {
  const now = new Date().toISOString();
  const priority = data.priority || data.impactAssessment?.situationIndicator || 'moderate';
  const loc = {
    address: data.location?.address || 'Reported Location',
    locality: data.location?.locality || 'Unspecified',
    landmark: data.location?.landmark || '',
  };
  if (typeof data.location?.lat === 'number' && Number.isFinite(data.location.lat)) {
    loc.lat = data.location.lat;
  }
  if (typeof data.location?.lng === 'number' && Number.isFinite(data.location.lng)) {
    loc.lng = data.location.lng;
  }

  return {
    id: data.id,
    disasterType: data.disasterType || 'other',
    title: data.title,
    description: data.description || '',
    location: loc,
    impactAssessment: {
      lifeThreatening: data.impactAssessment?.lifeThreatening || '0',
      injured: data.impactAssessment?.injured || '0',
      evacuation: data.impactAssessment?.evacuation || '0',
      situationIndicator: data.impactAssessment?.situationIndicator || priority,
    },
    reportedBy: data.reportedBy ?? null,
    submittedAt: data.submittedAt || now,
    updatedAt: data.updatedAt || now,
    status: data.status || 'submitted',
    priority,
    verificationStatus: data.verificationStatus || 'pending',
    assignedTeam: data.assignedTeam || undefined,
    evidence: Array.isArray(data.evidence) ? data.evidence : [],
    relatedIncidents: Array.isArray(data.relatedIncidents) ? data.relatedIncidents : [],
    aiAssessment: data.aiAssessment || buildRuleBasedTriage(data, priority, now),
    resources: Array.isArray(data.resources) ? data.resources : [],
    notes: Array.isArray(data.notes) ? data.notes : [],
    auditLog: Array.isArray(data.auditLog) ? data.auditLog : [],
  };
}

module.exports = {
  DisasterReport,
  DISASTER_TYPES,
  INCIDENT_STATUSES,
  SEVERITY_LEVELS,
  VERIFICATION_STATUSES,
  disasterReportSchemaDefinition,
  createDisasterReportRecord,
};
