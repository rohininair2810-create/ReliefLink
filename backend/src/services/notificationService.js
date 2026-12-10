const { Notification } = require('../models');
const { createNotificationRecord } = require('../models/Notification.model');
const { generateId } = require('../utils/idGenerator');
const { cleanDoc, cleanDocs } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');

async function createNotification(payload, actor, session = null) {
  const notification = createNotificationRecord({
    id: generateId('NOTIF'),
    recipientId: payload.recipientId || null,
    targetRole: payload.targetRole || 'all',
    title: payload.title,
    message: payload.message,
    type: payload.type || 'info',
    priority: payload.priority || 'medium',
    entityId: payload.entityId,
    entityType: payload.entityType,
    createdBy: actor?.id || 'SYSTEM',
  });

  const [created] = await Notification.create(
    [notification],
    session ? { session } : {}
  );
  return cleanDoc(created);
}

async function getNotificationsForUser(user, filters = {}) {
  const docs = await Notification.find({
    $or: [
      { recipientId: user.id },
      { recipientId: null, targetRole: { $in: ['all', user.role] } },
    ],
  })
    .sort({ createdAt: -1 })
    .lean();

  const mapped = cleanDocs(docs).map((n) => {
    const isRead = Boolean(
      n.read || (Array.isArray(n.readBy) && n.readBy.includes(user.id))
    );
    return { ...n, read: isRead };
  });

  if (filters.unreadOnly === 'true') {
    return mapped.filter((n) => !n.read);
  }
  return mapped;
}

async function markNotificationAsRead(notificationId, user) {
  const notif = await Notification.findOne({ id: notificationId }).lean();
  if (!notif) {
    throw new ApiError(404, 'Notification not found.');
  }

  const isRecipient =
    (notif.recipientId && notif.recipientId === user.id) ||
    (!notif.recipientId &&
      (notif.targetRole === 'all' || notif.targetRole === user.role));

  if (!isRecipient && user.role !== 'authority') {
    throw new ApiError(403, 'You cannot modify this notification.');
  }

  const update = { $addToSet: { readBy: user.id } };
  if (notif.recipientId === user.id) {
    update.$set = { read: true };
  }

  const updated = await Notification.findOneAndUpdate(
    { id: notificationId },
    update,
    { returnDocument: 'after' }
  ).lean();

  return { ...cleanDoc(updated), read: true };
}

async function markAllNotificationsAsRead(user) {
  const matchFilter = {
    $or: [
      { recipientId: user.id },
      { recipientId: null, targetRole: { $in: ['all', user.role] } },
    ],
  };

  const unreadForUser = await Notification.countDocuments({
    ...matchFilter,
    readBy: { $ne: user.id },
  });

  await Notification.updateMany(matchFilter, {
    $addToSet: { readBy: user.id },
  });

  await Notification.updateMany(
    { recipientId: user.id, read: false },
    { $set: { read: true } }
  );

  return { updatedCount: unreadForUser };
}

module.exports = {
  createNotification,
  getNotificationsForUser,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
