const mongoose = require('mongoose');
const { applyCleanJsonTransform } = require('../utils/modelHelpers');

const RESOURCE_CATEGORIES = [
  'food',
  'water',
  'medical',
  'shelter',
  'clothing_essentials',
  'specialist_assistance',
  'other',
];

const REQUEST_STATUSES = [
  'submitted',
  'under_review',
  'verified',
  'resources_allocated',
  'dispatched',
  'partially_delivered',
  'delivered',
  'cancelled',
];

const URGENCY_LEVELS = ['immediately', 'within_hours', 'later'];

const timelineSubSchema = new mongoose.Schema(
  {
    status: { type: String, required: true },
    timestamp: { type: Date, default: Date.now },
    note: { type: String, default: '' },
  },
  { _id: false }
);

const assistanceRequestSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  incidentId: { type: String, default: null, index: true },
  requestedBy: { type: String, required: true, index: true },
  category: { type: String, enum: RESOURCE_CATEGORIES, required: true },
  itemName: { type: String, required: true, trim: true },
  quantity: { type: Number, required: true, min: 1 },
  unit: { type: String, default: 'units' },
  urgency: { type: String, enum: URGENCY_LEVELS, default: 'immediately' },
  location: { type: String, default: '' },
  details: { type: String, default: '' },
  requested: { type: Number, required: true, min: 1 },
  allocated: { type: Number, default: 0, min: 0 },
  dispatched: { type: Number, default: 0, min: 0 },
  delivered: { type: Number, default: 0, min: 0 },
  status: { type: String, enum: REQUEST_STATUSES, default: 'submitted' },
  timeline: { type: [timelineSubSchema], default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

const assistanceRequestSchema = applyCleanJsonTransform(
  new mongoose.Schema(assistanceRequestSchemaDefinition, { collection: 'assistanceRequests' })
);

const AssistanceRequest =
  mongoose.models.AssistanceRequest ||
  mongoose.model('AssistanceRequest', assistanceRequestSchema);

function createAssistanceRequestRecord(data) {
  const now = new Date().toISOString();
  const qty = Number(data.quantity ?? data.requested ?? 1);
  return {
    id: data.id,
    incidentId: data.incidentId || null,
    requestedBy: data.requestedBy,
    category: data.category || 'other',
    itemName: data.itemName,
    quantity: qty,
    unit: data.unit || 'units',
    urgency: data.urgency || 'immediately',
    location: data.location || '',
    details: data.details || '',
    requested: qty,
    allocated: Number(data.allocated || 0),
    dispatched: Number(data.dispatched || 0),
    delivered: Number(data.delivered || 0),
    status: data.status || 'submitted',
    timeline: data.timeline || [
      {
        status: data.status || 'submitted',
        timestamp: data.createdAt || now,
        note: 'Assistance request created',
      },
    ],
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  };
}

module.exports = {
  AssistanceRequest,
  RESOURCE_CATEGORIES,
  REQUEST_STATUSES,
  URGENCY_LEVELS,
  assistanceRequestSchemaDefinition,
  createAssistanceRequestRecord,
};
