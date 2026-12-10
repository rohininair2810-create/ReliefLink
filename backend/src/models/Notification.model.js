const mongoose = require('mongoose');
const { applyCleanJsonTransform } = require('../utils/modelHelpers');

const notificationSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  recipientId: { type: String, default: null, index: true },
  targetRole: {
    type: String,
    enum: ['victim', 'volunteer', 'authority', 'donor', 'all'],
    default: 'all',
  },
  title: { type: String, required: true },
  message: { type: String, required: true },
  type: {
    type: String,
    enum: ['info', 'alert', 'assignment', 'donation', 'request'],
    default: 'info',
  },
  priority: {
    type: String,
    enum: ['low', 'medium', 'high', 'critical'],
    default: 'medium',
  },
  read: { type: Boolean, default: false },
  readBy: { type: [String], default: [] },
  entityId: { type: String },
  entityType: { type: String },
  createdBy: { type: String },
  createdAt: { type: Date, default: Date.now },
};

const notificationSchema = applyCleanJsonTransform(
  new mongoose.Schema(notificationSchemaDefinition, { collection: 'notifications' })
);

const Notification =
  mongoose.models.Notification || mongoose.model('Notification', notificationSchema);

function createNotificationRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    recipientId: data.recipientId || null,
    targetRole: data.targetRole || 'all',
    title: data.title,
    message: data.message,
    type: data.type || 'info',
    priority: data.priority || 'medium',
    read: Boolean(data.read),
    readBy: Array.isArray(data.readBy) ? data.readBy : [],
    entityId: data.entityId || undefined,
    entityType: data.entityType || undefined,
    createdBy: data.createdBy || 'SYSTEM',
    createdAt: data.createdAt || now,
  };
}

module.exports = {
  Notification,
  notificationSchemaDefinition,
  createNotificationRecord,
};
