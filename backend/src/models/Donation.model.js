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

/**
 * Future Mongoose Schema Blueprint for Donations collection (Phase 2).
 */
const donationSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  donorId: { type: String, required: true, index: true },
  donorName: { type: String, required: true },
  type: { type: String, enum: DONATION_TYPES, required: true },
  status: { type: String, enum: DONATION_STATUSES, default: 'registered' },
  preferredZone: { type: String },
  preferredCategory: { type: String },
  message: { type: String },
  amount: { type: Number },
  currency: { type: String, default: 'INR' },
  transactionRef: { type: String },
  items: { type: Array, default: [] },
  submittedAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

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
  DONATION_TYPES,
  DONATION_STATUSES,
  donationSchemaDefinition,
  createDonationRecord,
};
