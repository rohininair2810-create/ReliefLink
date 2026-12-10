const DISASTER_TYPES = ['flood', 'earthquake', 'fire', 'cyclone', 'landslide', 'industrial_accident', 'other'];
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

/**
 * Future Mongoose Schema Blueprint for DisasterReports collection (Phase 2).
 */
const disasterReportSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  disasterType: { type: String, enum: DISASTER_TYPES, required: true },
  title: { type: String, required: true, trim: true },
  description: { type: String, default: '' },
  location: {
    address: { type: String, required: true },
    locality: { type: String, required: true },
    landmark: { type: String },
    lat: { type: Number },
    lng: { type: Number },
  },
  impactAssessment: {
    lifeThreatening: { type: String, default: '0' },
    injured: { type: String, default: '0' },
    evacuation: { type: String, default: '0' },
    situationIndicator: { type: String, enum: SEVERITY_LEVELS, default: 'moderate' },
  },
  reportedBy: { type: String, required: true, index: true },
  status: { type: String, enum: INCIDENT_STATUSES, default: 'submitted' },
  priority: { type: String, enum: SEVERITY_LEVELS, default: 'moderate' },
  verificationStatus: { type: String, enum: VERIFICATION_STATUSES, default: 'pending' },
  assignedTeam: { type: String },
  evidence: { type: [String], default: [] },
  relatedIncidents: { type: [String], default: [] },
  aiAssessment: { type: Object },
  resources: { type: Array, default: [] },
  notes: { type: Array, default: [] },
  auditLog: { type: Array, default: [] },
  submittedAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

function createDisasterReportRecord(data) {
  const now = new Date().toISOString();
  const priority = data.priority || data.impactAssessment?.situationIndicator || 'moderate';
  return {
    id: data.id,
    disasterType: data.disasterType || 'other',
    title: data.title,
    description: data.description || '',
    location: {
      address: data.location?.address || 'Reported Location',
      locality: data.location?.locality || 'Unspecified',
      landmark: data.location?.landmark || '',
      lat: data.location?.lat ?? 19.2183,
      lng: data.location?.lng ?? 72.9781,
    },
    impactAssessment: {
      lifeThreatening: data.impactAssessment?.lifeThreatening || '0',
      injured: data.impactAssessment?.injured || '0',
      evacuation: data.impactAssessment?.evacuation || '0',
      situationIndicator: data.impactAssessment?.situationIndicator || priority,
    },
    reportedBy: data.reportedBy,
    submittedAt: data.submittedAt || now,
    updatedAt: data.updatedAt || now,
    status: data.status || 'submitted',
    priority,
    verificationStatus: data.verificationStatus || 'pending',
    assignedTeam: data.assignedTeam || undefined,
    evidence: data.evidence || [],
    relatedIncidents: data.relatedIncidents || [],
    aiAssessment: data.aiAssessment || {
      suggestedClassification: data.disasterType || 'other',
      preliminaryPriority: priority,
      confidence: 'medium',
      reasons: ['Citizen emergency report submitted', 'Automated triage summary generated'],
      missingInfo: ['Awaiting on-ground authority verification'],
      recommendedAction: 'Verify via local relief camp coordinator.',
      generatedAt: now,
      disclaimer: 'Preliminary automated summary for operational triage only.',
    },
    resources: data.resources || [],
    notes: data.notes || [],
    auditLog: data.auditLog || [],
  };
}

module.exports = {
  DISASTER_TYPES,
  INCIDENT_STATUSES,
  SEVERITY_LEVELS,
  VERIFICATION_STATUSES,
  disasterReportSchemaDefinition,
  createDisasterReportRecord,
};
