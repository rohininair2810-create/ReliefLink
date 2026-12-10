const { store } = require('../models/store');
const { createDonationRecord, DONATION_STATUSES } = require('../models/Donation.model');
const { createInventoryRecord, createAuditEntryRecord } = require('../models/Operations.model');
const { createNotification } = require('./notificationService');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');

function createDonation(payload, user) {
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

  const donation = createDonationRecord({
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

  store.donations.unshift(donation);

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Donation Pledged',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      timestamp: now,
      details: `Donation ${donation.id} registered (${donation.type}). Zone: ${donation.preferredZone}`,
      entityId: donation.id,
      entityType: 'donation',
    })
  );

  createNotification(
    {
      targetRole: ROLES.AUTHORITY,
      title: `New ${donation.type} Donation Received`,
      message: `${donation.donorName} pledged ${
        donation.type === 'monetary'
          ? `₹${Number(donation.amount).toLocaleString()}`
          : `${donation.items?.[0]?.quantity || ''} ${donation.items?.[0]?.name || 'supplies'}`
      }.`,
      type: 'donation',
      priority: 'medium',
      entityId: donation.id,
      entityType: 'donation',
    },
    user
  );

  return donation;
}

function getDonations(filters = {}, user) {
  let list = store.donations;
  if (user.role === ROLES.DONOR) {
    list = list.filter((d) => d.donorId === user.id);
  }
  if (filters.type && filters.type !== 'all') {
    list = list.filter((d) => d.type === filters.type);
  }
  if (filters.status && filters.status !== 'all') {
    list = list.filter((d) => d.status === filters.status);
  }
  return list;
}

function getDonationById(id, user) {
  const donation = store.donations.find((d) => d.id === id);
  if (!donation) {
    throw new ApiError(404, `Donation '${id}' not found.`);
  }
  if (user.role === ROLES.DONOR && donation.donorId !== user.id) {
    throw new ApiError(403, 'You are not authorized to view another donor’s record.');
  }
  return donation;
}

function trackDonation(id, user) {
  const donation = getDonationById(id, user);
  const steps =
    donation.type === 'monetary'
      ? ['registered', 'allocated', 'distributed']
      : ['registered', 'received', 'inspected', 'added_to_inventory', 'allocated', 'distributed'];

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

function updateDonationStatus(id, payload, user) {
  const idx = store.donations.findIndex((d) => d.id === id);
  if (idx === -1) {
    throw new ApiError(404, `Donation '${id}' not found.`);
  }

  const existing = store.donations[idx];
  const approved = payload.approved;
  let nextStatus = payload.status;

  if (approved !== undefined) {
    nextStatus = approved ? 'added_to_inventory' : 'rejected';
  }

  if (!DONATION_STATUSES.includes(nextStatus)) {
    throw new ApiError(400, `Invalid donation status '${nextStatus}'.`);
  }

  const now = new Date().toISOString();
  const updated = {
    ...existing,
    status: nextStatus,
    updatedAt: now,
    items: existing.items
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
      : undefined,
  };

  store.donations[idx] = updated;

  let createdInventoryItems = [];
  if (nextStatus === 'added_to_inventory' && Array.isArray(updated.items)) {
    createdInventoryItems = updated.items.map((it) => {
      const invItem = createInventoryRecord({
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
      });
      store.inventory.unshift(invItem);
      return invItem;
    });
  }

  store.auditLogs.unshift(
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
    })
  );

  createNotification(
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
    user
  );

  return { donation: updated, addedInventory: createdInventoryItems };
}

module.exports = {
  createDonation,
  getDonations,
  getDonationById,
  trackDonation,
  updateDonationStatus,
};
