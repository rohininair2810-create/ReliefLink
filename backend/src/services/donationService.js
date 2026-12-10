const mongoose = require('mongoose');
const { Donation, Inventory, AuditLog } = require('../models');
const {
  createDonationRecord,
  DONATION_STATUSES,
} = require('../models/Donation.model');
const {
  createInventoryRecord,
  createAuditEntryRecord,
} = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const { cleanDoc, cleanDocs } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');

async function createDonation(payload, user) {
  const now = new Date().toISOString();
  const donationId = generateId('DON');

  const items =
    payload.type === 'material' && Array.isArray(payload.items)
      ? payload.items.map((it) => ({
          id: generateId('DI'),
          name: it.name,
          category: it.category || payload.preferredCategory || 'other',
          quantity: Number(it.quantity),
          unit: it.unit || 'units',
          condition: it.condition || 'good',
          expiryDate: it.expiryDate,
          pickupDropoff: it.pickupDropoff || 'dropoff',
          location: it.location || 'Central Warehouse – Thane',
          inspectionStatus: 'pending',
        }))
      : undefined;

  const donationData = createDonationRecord({
    id: donationId,
    donorId: user.id,
    donorName: payload.donorName || user.organisation || user.name,
    type: payload.type,
    status: payload.type === 'monetary' ? 'allocated' : 'received',
    submittedAt: now,
    updatedAt: now,
    preferredZone: payload.preferredZone,
    preferredCategory: payload.preferredCategory,
    message: payload.message,
    amount: payload.amount,
    currency: payload.currency || 'INR',
    items,
  });

  const session = await mongoose.startSession();
  let created;
  try {
    await session.withTransaction(async () => {
      const [doc] = await Donation.create([donationData], { session });
      created = doc;

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: 'Donation Pledged',
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            timestamp: now,
            details: `Donation ${donationData.id} registered (${donationData.type}). Zone: ${donationData.preferredZone}`,
            entityId: donationData.id,
            entityType: 'donation',
          }),
        ],
        { session }
      );

      await createNotification(
        {
          targetRole: ROLES.AUTHORITY,
          title: `New ${donationData.type} Donation Received`,
          message: `${donationData.donorName} pledged ${
            donationData.type === 'monetary'
              ? `₹${Number(donationData.amount).toLocaleString()}`
              : `${donationData.items?.[0]?.quantity || ''} ${donationData.items?.[0]?.name || 'supplies'}`
          }.`,
          type: 'donation',
          priority: 'medium',
          entityId: donationData.id,
          entityType: 'donation',
        },
        user,
        session
      );
    });
  } finally {
    await session.endSession();
  }

  return cleanDoc(created);
}

async function getDonations(filters = {}, user) {
  const query = {};
  if (user.role === ROLES.DONOR) {
    query.donorId = user.id;
  }
  if (filters.type && filters.type !== 'all') {
    query.type = filters.type;
  }
  if (filters.status && filters.status !== 'all') {
    query.status = filters.status;
  }

  const docs = await Donation.find(query).sort({ submittedAt: -1 }).lean();
  return cleanDocs(docs);
}

async function getDonationById(id, user) {
  const donation = await Donation.findOne({ id }).lean();
  if (!donation) {
    throw new ApiError(404, `Donation '${id}' not found.`);
  }
  if (user.role === ROLES.DONOR && donation.donorId !== user.id) {
    throw new ApiError(403, 'You are not authorized to view another donor’s record.');
  }
  return cleanDoc(donation);
}

async function trackDonation(id, user) {
  const donation = await getDonationById(id, user);
  const steps =
    donation.type === 'monetary'
      ? ['registered', 'allocated', 'distributed']
      : [
          'registered',
          'received',
          'inspected',
          'added_to_inventory',
          'allocated',
          'distributed',
        ];

  const currentStepIndex = Math.max(0, steps.indexOf(donation.status));
  return {
    donation,
    steps: steps.map((step, index) => ({
      step,
      completed: index <= currentStepIndex && donation.status !== 'rejected',
      current: step === donation.status,
    })),
  };
}

async function updateDonationStatus(id, payload, user) {
  const approved = payload.approved;
  let nextStatus = payload.status;

  if (approved !== undefined) {
    nextStatus = approved ? 'added_to_inventory' : 'rejected';
  }

  if (!DONATION_STATUSES.includes(nextStatus)) {
    throw new ApiError(400, `Invalid donation status '${nextStatus}'.`);
  }

  const now = new Date().toISOString();
  const session = await mongoose.startSession();
  let updatedDonation;
  let createdInventoryItems = [];

  try {
    await session.withTransaction(async () => {
      const existing = await Donation.findOne({ id }).session(session).lean();
      if (!existing) {
        throw new ApiError(404, `Donation '${id}' not found.`);
      }

      // Guard against duplicate inspection/stock creation retries
      if (
        approved !== undefined &&
        (existing.status === 'added_to_inventory' || existing.status === 'rejected')
      ) {
        throw new ApiError(
          409,
          `Donation '${id}' has already been ${existing.status.replace(/_/g, ' ')}.`
        );
      }

      const nextItems = Array.isArray(existing.items)
        ? existing.items.map((it) => ({
            ...it,
            inspectionStatus:
              approved !== undefined
                ? approved
                  ? 'accepted'
                  : 'rejected'
                : it.inspectionStatus,
            inspectionNotes: payload.inspectionNotes || it.inspectionNotes,
          }))
        : undefined;

      const setUpdate = {
        status: nextStatus,
        updatedAt: now,
      };
      if (nextItems !== undefined) {
        setUpdate.items = nextItems;
      }

      updatedDonation = await Donation.findOneAndUpdate(
        { id },
        { $set: setUpdate },
        { returnDocument: 'after', session }
      ).lean();

      if (nextStatus === 'added_to_inventory' && Array.isArray(updatedDonation.items)) {
        const invRecords = updatedDonation.items.map((it) =>
          createInventoryRecord({
            id: generateId('INV'),
            name: it.name,
            category: it.category,
            totalStock: it.quantity,
            reservedStock: 0,
            availableStock: it.quantity,
            requiredStock: it.quantity,
            warehouse: it.location || 'Central Warehouse – Thane',
            condition: 'good',
            inspectionStatus: 'inspected',
            unit: it.unit,
            lastUpdated: now,
          })
        );
        const inserted = await Inventory.insertMany(invRecords, { session });
        createdInventoryItems = cleanDocs(inserted);
      }

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: `Donation ${nextStatus.replace(/_/g, ' ').toUpperCase()}`,
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            timestamp: now,
            details: `Donation ${id} updated to ${nextStatus}`,
            entityId: id,
            entityType: 'donation',
          }),
        ],
        { session }
      );

      await createNotification(
        {
          recipientId: existing.donorId,
          targetRole: ROLES.DONOR,
          title: `Donation ${id} Update`,
          message: `Your contribution ${id} is now ${nextStatus.replace(/_/g, ' ')}.`,
          type: 'donation',
          priority: 'medium',
          entityId: id,
          entityType: 'donation',
        },
        user,
        session
      );
    });
  } finally {
    await session.endSession();
  }

  return {
    donation: cleanDoc(updatedDonation),
    addedInventory: createdInventoryItems,
  };
}

module.exports = {
  createDonation,
  getDonations,
  getDonationById,
  trackDonation,
  updateDonationStatus,
};
