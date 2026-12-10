/**
 * Future Mongoose Schema Blueprints for supporting operational entities.
 */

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
    expiresAt: data.expiresAt || undefined,
  };
}

function createAuditEntryRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    action: data.action,
    actorId: data.actorId,
    actorName: data.actorName,
    actorRole: data.actorRole,
    timestamp: data.timestamp || now,
    details: data.details || undefined,
    entityId: data.entityId || undefined,
    entityType: data.entityType || undefined,
  };
}

module.exports = {
  createInventoryRecord,
  createAnnouncementRecord,
  createAuditEntryRecord,
};
