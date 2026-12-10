const mongoose = require('mongoose');
const { applyCleanJsonTransform } = require('../utils/modelHelpers');

const inventorySchema = applyCleanJsonTransform(
  new mongoose.Schema(
    {
      id: { type: String, required: true, unique: true, index: true },
      name: { type: String, required: true, trim: true },
      category: { type: String, default: 'other', index: true },
      totalStock: { type: Number, required: true, min: 0 },
      reservedStock: { type: Number, default: 0, min: 0 },
      availableStock: { type: Number, required: true, min: 0 },
      requiredStock: { type: Number, default: 0, min: 0 },
      incomingStock: { type: Number, default: 0, min: 0 },
      unavailableStock: { type: Number, default: 0, min: 0 },
      warehouse: { type: String, default: 'Central Warehouse – Thane' },
      expiryDate: { type: String },
      condition: { type: String, enum: ['good', 'fair', 'poor'], default: 'good' },
      inspectionStatus: {
        type: String,
        enum: ['inspected', 'pending_inspection', 'rejected'],
        default: 'inspected',
      },
      unit: { type: String, default: 'units' },
      lastUpdated: { type: Date, default: Date.now },
    },
    { collection: 'inventory' }
  )
);

const distributionSchema = applyCleanJsonTransform(
  new mongoose.Schema(
    {
      id: { type: String, required: true, unique: true, index: true },
      incidentId: { type: String, required: true, index: true },
      resourceId: { type: String, required: true },
      inventoryId: { type: String, index: true },
      resourceName: { type: String, required: true },
      quantity: { type: Number, required: true, min: 1 },
      allocatedQuantity: { type: Number, default: 0, min: 0 },
      dispatchedQuantity: { type: Number, default: 0, min: 0 },
      deliveredQuantity: { type: Number, default: 0, min: 0 },
      assignedTeam: { type: String, default: 'District Relief Logistics Team' },
      distributionCentre: { type: String, default: 'Central Warehouse – Thane' },
      status: { type: String, default: 'resources_allocated' },
      createdAt: { type: Date, default: Date.now },
      updatedAt: { type: Date, default: Date.now },
      confirmedBy: { type: String },
      confirmedById: { type: String },
    },
    { collection: 'distributions' }
  )
);

const facilitySchema = applyCleanJsonTransform(
  new mongoose.Schema(
    {
      id: { type: String, required: true, unique: true, index: true },
      name: { type: String, required: true, trim: true },
      type: { type: String, required: true },
      address: { type: String, required: true },
      locality: { type: String, required: true },
      lat: { type: Number, required: true },
      lng: { type: Number, required: true },
      phone: { type: String },
      services: { type: [String], default: [] },
      status: {
        type: String,
        enum: ['operational', 'limited', 'closed', 'unknown'],
        default: 'operational',
      },
      lastVerified: { type: Date, default: Date.now },
      distance: { type: Number },
      capacity: { type: Number },
      currentOccupancy: { type: Number },
    },
    { collection: 'facilities' }
  )
);

const ngoSchema = applyCleanJsonTransform(
  new mongoose.Schema(
    {
      id: { type: String, required: true, unique: true, index: true },
      name: { type: String, required: true, trim: true },
      type: { type: String, required: true },
      address: { type: String, required: true },
      locality: { type: String, required: true },
      lat: { type: Number },
      lng: { type: Number },
      phone: { type: String, required: true },
      email: { type: String },
      services: { type: [String], default: [] },
      capacity: { type: Number },
      currentOccupancy: { type: Number },
      status: {
        type: String,
        enum: ['operational', 'limited', 'closed', 'unknown'],
        default: 'operational',
      },
      contactPerson: { type: String },
      lastUpdated: { type: Date, default: Date.now },
    },
    { collection: 'ngos' }
  )
);

const announcementSchema = applyCleanJsonTransform(
  new mongoose.Schema(
    {
      id: { type: String, required: true, unique: true, index: true },
      title: { type: String, required: true, trim: true },
      message: { type: String, required: true },
      audience: { type: [String], default: ['all'] },
      priority: {
        type: String,
        enum: ['low', 'medium', 'high', 'critical'],
        default: 'medium',
      },
      publishedAt: { type: Date, default: Date.now },
      publishedBy: { type: String, default: 'District Disaster Coordinator' },
      publishedById: { type: String },
      expiresAt: { type: Date },
    },
    { collection: 'announcements' }
  )
);

const auditLogSchema = applyCleanJsonTransform(
  new mongoose.Schema(
    {
      id: { type: String, required: true, unique: true, index: true },
      action: { type: String, required: true },
      actorId: { type: String, default: null },
      actorName: { type: String, required: true },
      actorRole: { type: String, required: true },
      timestamp: { type: Date, default: Date.now, index: true },
      details: { type: String },
      entityId: { type: String },
      entityType: { type: String },
    },
    { collection: 'auditLogs' }
  )
);

const idempotencySchema = new mongoose.Schema(
  {
    key: { type: String, required: true, unique: true, index: true },
    scope: { type: String, required: true },
    statusCode: { type: Number, required: true },
    responseBody: { type: mongoose.Schema.Types.Mixed, required: true },
    createdAt: { type: Date, default: Date.now, expires: 86400 },
  },
  { collection: 'idempotencyRecords' }
);

const Inventory =
  mongoose.models.Inventory || mongoose.model('Inventory', inventorySchema);
const Distribution =
  mongoose.models.Distribution || mongoose.model('Distribution', distributionSchema);
const Facility =
  mongoose.models.Facility || mongoose.model('Facility', facilitySchema);
const NGO = mongoose.models.NGO || mongoose.model('NGO', ngoSchema);
const Announcement =
  mongoose.models.Announcement || mongoose.model('Announcement', announcementSchema);
const AuditLog =
  mongoose.models.AuditLog || mongoose.model('AuditLog', auditLogSchema);
const IdempotencyRecord =
  mongoose.models.IdempotencyRecord ||
  mongoose.model('IdempotencyRecord', idempotencySchema);

function createInventoryRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    name: data.name,
    category: data.category || 'other',
    totalStock: Number(data.totalStock ?? 0),
    reservedStock: Number(data.reservedStock ?? 0),
    availableStock: Number(data.availableStock ?? data.totalStock ?? 0),
    requiredStock: Number(data.requiredStock ?? data.totalStock ?? 0),
    incomingStock: Number(data.incomingStock ?? 0),
    unavailableStock: Number(data.unavailableStock ?? 0),
    warehouse: data.warehouse || 'Central Warehouse – Thane',
    expiryDate: data.expiryDate || undefined,
    condition: data.condition || 'good',
    inspectionStatus: data.inspectionStatus || 'inspected',
    unit: data.unit || 'units',
    lastUpdated: data.lastUpdated || now,
  };
}

function createAnnouncementRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    title: data.title,
    message: data.message,
    audience: Array.isArray(data.audience) ? data.audience : [data.audience || 'all'],
    priority: data.priority || 'medium',
    publishedAt: data.publishedAt || now,
    publishedBy: data.publishedBy || 'District Disaster Coordinator',
    publishedById: data.publishedById || undefined,
    expiresAt: data.expiresAt || undefined,
  };
}

function createAuditEntryRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    action: data.action,
    actorId: data.actorId ?? null,
    actorName: data.actorName || 'Guest Reporter',
    actorRole: data.actorRole || 'guest',
    timestamp: data.timestamp || now,
    details: data.details || undefined,
    entityId: data.entityId || undefined,
    entityType: data.entityType || undefined,
  };
}

module.exports = {
  Inventory,
  Distribution,
  Facility,
  NGO,
  Announcement,
  AuditLog,
  IdempotencyRecord,
  createInventoryRecord,
  createAnnouncementRecord,
  createAuditEntryRecord,
};
