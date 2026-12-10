const mongoose = require('mongoose');
const { applyCleanJsonTransform } = require('../utils/modelHelpers');

const DONATION_TYPES = ['monetary', 'material'];
const DONATION_STATUSES = [
  'registered',
  'received',
  'inspected',
  'accepted',
  'rejected',
  'added_to_inventory',
  'allocated',
  'distributed',
];

const donationItemSubSchema = new mongoose.Schema(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    category: { type: String, required: true },
    quantity: { type: Number, required: true, min: 1 },
    unit: { type: String, default: 'units' },
    condition: { type: String, enum: ['new', 'good', 'fair'], default: 'good' },
    expiryDate: { type: String },
    pickupDropoff: { type: String, enum: ['pickup', 'dropoff'], default: 'dropoff' },
    location: { type: String },
    inspectionStatus: {
      type: String,
      enum: ['pending', 'accepted', 'rejected'],
      default: 'pending',
    },
    inspectionNotes: { type: String },
  },
  { _id: false }
);

const donationSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  donorId: { type: String, required: true, index: true },
  donorName: { type: String, required: true },
  type: { type: String, enum: DONATION_TYPES, required: true },
  status: { type: String, enum: DONATION_STATUSES, default: 'registered' },
  preferredZone: { type: String },
  preferredCategory: { type: String },
  message: { type: String },
  amount: { type: Number, min: 0 },
  currency: { type: String, default: 'INR' },
  transactionRef: { type: String },
  items: { type: [donationItemSubSchema], default: undefined },
  submittedAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

const donationSchema = applyCleanJsonTransform(
  new mongoose.Schema(donationSchemaDefinition, { collection: 'donations' })
);

const Donation = mongoose.models.Donation || mongoose.model('Donation', donationSchema);

function createDonationRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    donorId: data.donorId,
    donorName: data.donorName,
    type: data.type,
    status: data.status || (data.type === 'monetary' ? 'allocated' : 'received'),
    submittedAt: data.submittedAt || now,
    updatedAt: data.updatedAt || now,
    preferredZone: data.preferredZone || 'District Priority',
    preferredCategory: data.preferredCategory || undefined,
    message: data.message || undefined,
    amount: data.type === 'monetary' ? Number(data.amount) : undefined,
    currency: data.type === 'monetary' ? data.currency || 'INR' : undefined,
    transactionRef:
      data.type === 'monetary'
        ? data.transactionRef || `TXN-RL-${Date.now().toString().slice(-8)}`
        : undefined,
    items: data.type === 'material' ? data.items || [] : undefined,
  };
}

module.exports = {
  Donation,
  DONATION_TYPES,
  DONATION_STATUSES,
  donationSchemaDefinition,
  createDonationRecord,
};
