const mongoose = require('mongoose');
const {
  Inventory,
  Distribution,
  Facility,
  NGO,
  Announcement,
  AuditLog,
  DisasterReport,
  AssistanceRequest,
  IdempotencyRecord,
} = require('../models');
const {
  createInventoryRecord,
  createAnnouncementRecord,
  createAuditEntryRecord,
} = require('../models/Operations.model');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const { cleanDoc, cleanDocs } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');
const reportService = require('./reportService');
const requestService = require('./requestService');
const volunteerService = require('./volunteerService');
const assignmentService = require('./assignmentService');
const donationService = require('./donationService');
const notificationService = require('./notificationService');

async function getBootstrapData(user) {
  const isAuthority = user.role === ROLES.AUTHORITY;
  const isVolunteer = user.role === ROLES.VOLUNTEER;
  const isVictim = user.role === ROLES.VICTIM;
  const isDonor = user.role === ROLES.DONOR;

  const [
    volunteers,
    assignments,
    donations,
    inventory,
    distributions,
    ngos,
    facilities,
    announcements,
    auditLog,
    notifications,
    assistanceRequests,
  ] = await Promise.all([
    isAuthority || isVolunteer
      ? volunteerService.getVolunteerProfiles({}, user)
      : Promise.resolve([]),
    isAuthority || isVolunteer
      ? assignmentService.getAssignments({}, user)
      : Promise.resolve([]),
    isAuthority || isDonor
      ? donationService.getDonations({}, user)
      : Promise.resolve([]),
    isAuthority ? getInventory() : Promise.resolve([]),
    isAuthority ? getDistributions() : Promise.resolve([]),
    getNGOs(),
    getFacilities(),
    getAnnouncements(user),
    isAuthority ? getAuditLogs() : Promise.resolve([]),
    notificationService.getNotificationsForUser(user),
    isAuthority || isVictim
      ? requestService.getAssistanceRequests({}, user)
      : Promise.resolve([]),
  ]);

  let incidents = [];
  if (isAuthority || isVictim) {
    incidents = await reportService.getReports({}, user);
  } else if (isVolunteer) {
    // Volunteers only receive incidents linked to their assigned tasks
    const assignedIncidentIds = [...new Set(assignments.map((a) => a.incidentId).filter(Boolean))];
    if (assignedIncidentIds.length > 0) {
      const docs = await DisasterReport.find({ id: { $in: assignedIncidentIds } })
        .sort({ submittedAt: -1 })
        .lean();
      incidents = cleanDocs(docs);
    }
  }

  return {
    incidents,
    assistanceRequests,
    volunteers,
    inventory,
    donations,
    facilities,
    ngos,
    announcements,
    distributions,
    assignments,
    auditLog,
    notifications,
  };
}

async function getInventory() {
  const docs = await Inventory.find({}).sort({ lastUpdated: -1 }).lean();
  return cleanDocs(docs);
}

async function createInventoryItem(payload, user) {
  const itemData = createInventoryRecord({
    id: generateId('INV'),
    name: payload.name,
    category: payload.category,
    totalStock: payload.totalStock,
    reservedStock: 0,
    availableStock: payload.totalStock,
    requiredStock: payload.requiredStock || payload.totalStock,
    warehouse: payload.warehouse,
    unit: payload.unit,
  });

  const created = await Inventory.create(itemData);

  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Inventory Stock Added',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Added ${itemData.totalStock} ${itemData.unit} of ${itemData.name} at ${itemData.warehouse}`,
      entityId: itemData.id,
      entityType: 'inventory',
    })
  );

  return cleanDoc(created);
}

async function allocateInventory(
  inventoryId,
  { incidentId, quantity, assignedTeam, resourceId },
  user,
  idempotencyKey = null
) {
  const qty = Number(quantity);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new ApiError(400, 'Allocation quantity must be greater than 0.');
  }

  if (idempotencyKey) {
    const existingIdem = await IdempotencyRecord.findOne({
      key: `${user.id}:allocate:${inventoryId}:${idempotencyKey}`,
    }).lean();
    if (existingIdem) {
      return existingIdem.responseBody;
    }
  }

  const now = new Date().toISOString();
  const session = await mongoose.startSession();
  let result;

  try {
    await session.withTransaction(async () => {
      const incident = await DisasterReport.findOne({ id: incidentId }).session(session);
      if (!incident) {
        throw new ApiError(404, `Target incident '${incidentId}' not found.`);
      }

      // Guarded atomic stock update preventing negative availableStock under concurrency
      const updatedItem = await Inventory.findOneAndUpdate(
        { id: inventoryId, availableStock: { $gte: qty } },
        {
          $inc: { reservedStock: qty, availableStock: -qty },
          $set: { lastUpdated: now },
        },
        { returnDocument: 'after', session }
      ).lean();

      if (!updatedItem) {
        const existingItem = await Inventory.findOne({ id: inventoryId })
          .session(session)
          .lean();
        if (!existingItem) {
          throw new ApiError(404, `Inventory item '${inventoryId}' not found.`);
        }
        throw new ApiError(
          400,
          `Cannot allocate ${qty} ${existingItem.unit}. Only ${existingItem.availableStock} ${existingItem.unit} available.`
        );
      }

      let matchedResourceId = resourceId || updatedItem.id;
      let matched = false;
      incident.resources = incident.resources.map((r) => {
        const plain = typeof r.toObject === 'function' ? r.toObject() : r;
        const isMatch = resourceId
          ? plain.id === resourceId
          : !matched && plain.category === updatedItem.category;
        if (isMatch) {
          matched = true;
          matchedResourceId = plain.id;
          return {
            ...plain,
            allocated: plain.allocated + qty,
            dispatched: (plain.dispatched || 0) + qty,
            status: 'resources_allocated',
          };
        }
        return plain;
      });
      incident.status = 'resources_allocated';
      incident.updatedAt = now;
      await incident.save({ session });

      // Sync matching AssistanceRequest if one exists for this incident/category
      const reqFilter = resourceId
        ? { id: resourceId, incidentId: incident.id }
        : { incidentId: incident.id, category: updatedItem.category };
      const linkedReq = await AssistanceRequest.findOne(reqFilter).session(session);
      if (linkedReq) {
        linkedReq.allocated += qty;
        linkedReq.dispatched += qty;
        linkedReq.status = 'resources_allocated';
        linkedReq.updatedAt = now;
        linkedReq.timeline.push({
          status: 'resources_allocated',
          timestamp: now,
          note: `Allocated ${qty} ${updatedItem.unit} of ${updatedItem.name}`,
        });
        await linkedReq.save({ session });
      }

      const [createdDistribution] = await Distribution.create(
        [
          {
            id: generateId('DIST'),
            incidentId: incident.id,
            resourceId: matchedResourceId,
            inventoryId: updatedItem.id,
            resourceName: updatedItem.name,
            quantity: qty,
            allocatedQuantity: qty,
            dispatchedQuantity: qty,
            deliveredQuantity: 0,
            assignedTeam:
              assignedTeam || incident.assignedTeam || 'District Relief Logistics Team',
            distributionCentre: updatedItem.warehouse,
            status: 'resources_allocated',
            createdAt: now,
            updatedAt: now,
          },
        ],
        { session }
      );

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: 'Supplies Allocated',
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            timestamp: now,
            details: `Allocated ${qty} ${updatedItem.unit} of ${updatedItem.name} to ${incidentId} (${createdDistribution.id})`,
            entityId: updatedItem.id,
            entityType: 'inventory',
          }),
        ],
        { session }
      );

      result = {
        inventoryItem: cleanDoc(updatedItem),
        incident: cleanDoc(incident),
        distribution: cleanDoc(createdDistribution),
      };

      if (idempotencyKey) {
        await IdempotencyRecord.create(
          [
            {
              key: `${user.id}:allocate:${inventoryId}:${idempotencyKey}`,
              scope: 'allocateInventory',
              statusCode: 200,
              responseBody: result,
            },
          ],
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  return result;
}

async function getDistributions() {
  const docs = await Distribution.find({}).sort({ createdAt: -1 }).lean();
  return cleanDocs(docs);
}

async function confirmDistributionDelivery(
  id,
  quantityDelivered,
  user,
  idempotencyKey = null
) {
  const qty = Number(quantityDelivered);
  if (!Number.isFinite(qty) || qty <= 0) {
    throw new ApiError(400, 'Delivered quantity must be greater than 0.');
  }

  if (idempotencyKey) {
    const existingIdem = await IdempotencyRecord.findOne({
      key: `${user.id}:deliver:${id}:${idempotencyKey}`,
    }).lean();
    if (existingIdem) {
      return existingIdem.responseBody;
    }
  }

  const now = new Date().toISOString();
  const session = await mongoose.startSession();
  let updatedDistribution;

  try {
    await session.withTransaction(async () => {
      const existing = await Distribution.findOne({ id }).session(session).lean();
      if (!existing) {
        throw new ApiError(404, `Distribution '${id}' not found.`);
      }

      if (existing.status === 'delivered' || existing.deliveredQuantity >= existing.quantity) {
        throw new ApiError(409, `Distribution '${id}' has already been fully delivered.`);
      }

      const remaining = existing.quantity - existing.deliveredQuantity;
      if (qty > remaining) {
        throw new ApiError(
          400,
          `Cannot confirm delivery of ${qty} units. Only ${remaining} remaining on distribution '${id}'.`
        );
      }

      const newDelivered = existing.deliveredQuantity + qty;
      const isCompleted = newDelivered >= existing.quantity;
      const nextStatus = isCompleted ? 'delivered' : 'partially_delivered';

      updatedDistribution = await Distribution.findOneAndUpdate(
        { id, deliveredQuantity: existing.deliveredQuantity },
        {
          $set: {
            deliveredQuantity: newDelivered,
            status: nextStatus,
            updatedAt: now,
            confirmedBy: user.name,
            confirmedById: user.id,
          },
        },
        { returnDocument: 'after', session }
      ).lean();

      if (!updatedDistribution) {
        throw new ApiError(409, 'Concurrent delivery update detected. Please retry.');
      }

      // Guarded inventory stock deduction on physical delivery
      if (existing.inventoryId) {
        await Inventory.findOneAndUpdate(
          {
            id: existing.inventoryId,
            reservedStock: { $gte: qty },
            totalStock: { $gte: qty },
          },
          {
            $inc: { reservedStock: -qty, totalStock: -qty },
            $set: { lastUpdated: now },
          },
          { session }
        );
      }

      // Sync linked incident resources and status
      if (existing.incidentId) {
        const inc = await DisasterReport.findOne({ id: existing.incidentId }).session(session);
        if (inc) {
          let resourceUpdated = false;
          inc.resources = inc.resources.map((r) => {
            const plain = typeof r.toObject === 'function' ? r.toObject() : r;
            const matches =
              plain.id === existing.resourceId ||
              (!resourceUpdated && plain.itemName === existing.resourceName);
            if (matches) {
              resourceUpdated = true;
              const nextResDelivered = Math.min(plain.requested, plain.delivered + qty);
              return {
                ...plain,
                delivered: nextResDelivered,
                status: nextResDelivered >= plain.requested ? 'delivered' : 'partially_delivered',
              };
            }
            return plain;
          });

          const allDelivered =
            inc.resources.length > 0 &&
            inc.resources.every((r) => r.delivered >= r.requested);
          inc.status = allDelivered ? 'delivered' : 'partially_delivered';
          inc.updatedAt = now;
          await inc.save({ session });
        }
      }

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: 'Delivery Confirmed',
            actorId: user.id,
            actorName: user.name,
            actorRole: user.role,
            timestamp: now,
            details: `Distribution ${id}: ${newDelivered}/${existing.quantity} delivered`,
            entityId: id,
            entityType: 'distribution',
          }),
        ],
        { session }
      );

      if (idempotencyKey) {
        await IdempotencyRecord.create(
          [
            {
              key: `${user.id}:deliver:${id}:${idempotencyKey}`,
              scope: 'confirmDelivery',
              statusCode: 200,
              responseBody: cleanDoc(updatedDistribution),
            },
          ],
          { session }
        );
      }
    });
  } finally {
    await session.endSession();
  }

  return cleanDoc(updatedDistribution);
}

async function getFacilities() {
  const docs = await Facility.find({}).sort({ id: 1 }).lean();
  return cleanDocs(docs);
}

async function getNGOs() {
  const docs = await NGO.find({}).sort({ id: 1 }).lean();
  return cleanDocs(docs);
}

async function getAnnouncements(user) {
  if (!user || user.role === ROLES.AUTHORITY) {
    const docs = await Announcement.find({}).sort({ publishedAt: -1 }).lean();
    return cleanDocs(docs);
  }
  const roleAudienceMap = {
    victim: 'victims',
    volunteer: 'volunteers',
    donor: 'donors',
  };
  const key = roleAudienceMap[user.role];
  const allowedAudiences = key ? ['all', key] : ['all'];
  const docs = await Announcement.find({ audience: { $in: allowedAudiences } })
    .sort({ publishedAt: -1 })
    .lean();
  return cleanDocs(docs);
}

async function createAnnouncement(payload, user) {
  const annData = createAnnouncementRecord({
    id: generateId('ANN'),
    title: payload.title,
    message: payload.message,
    audience: Array.isArray(payload.audience)
      ? payload.audience
      : [payload.audience || 'all'],
    priority: payload.priority || 'medium',
    publishedBy: user.name,
    publishedById: user.id,
  });

  const created = await Announcement.create(annData);

  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Announcement Broadcast',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Broadcast "${annData.title}" to ${annData.audience.join(', ')}`,
      entityId: annData.id,
      entityType: 'announcement',
    })
  );

  return cleanDoc(created);
}

async function deleteAnnouncement(id, user) {
  const removed = await Announcement.findOneAndDelete({ id }).lean();
  if (!removed) {
    throw new ApiError(404, `Announcement '${id}' not found.`);
  }

  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Announcement Deleted',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Removed announcement ${id}`,
      entityId: id,
      entityType: 'announcement',
    })
  );

  return cleanDoc(removed);
}

async function getAuditLogs() {
  const docs = await AuditLog.find({}).sort({ timestamp: -1 }).lean();
  return cleanDocs(docs);
}

module.exports = {
  getBootstrapData,
  getInventory,
  createInventoryItem,
  allocateInventory,
  getDistributions,
  confirmDistributionDelivery,
  getFacilities,
  getNGOs,
  getAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  getAuditLogs,
};
