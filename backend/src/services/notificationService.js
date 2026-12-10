const { store } = require('../models/store');
const { createNotificationRecord } = require('../models/Notification.model');
const { generateId } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');

function createNotification(payload, actor) {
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

  store.notifications.unshift(notification);
  return notification;
}

function getNotificationsForUser(user, filters = {}) {
  const list = store.notifications
    .filter((n) => {
      if (n.recipientId && n.recipientId === user.id) return true;
      if (!n.recipientId && (n.targetRole === 'all' || n.targetRole === user.role)) return true;
      return false;
    })
    .map((n) => {
      const isRead = n.read || n.readBy.includes(user.id);
      return { ...n, read: isRead };
    });

  if (filters.unreadOnly === 'true') {
    return list.filter((n) => !n.read);
  }
  return list;
}

function markNotificationAsRead(notificationId, user) {
  const idx = store.notifications.findIndex((n) => n.id === notificationId);
  if (idx === -1) {
    throw new ApiError(404, 'Notification not found.');
  }

  const notif = store.notifications[idx];
  const isRecipient =
    (notif.recipientId && notif.recipientId === user.id) ||
    (!notif.recipientId && (notif.targetRole === 'all' || notif.targetRole === user.role));

  if (!isRecipient && user.role !== 'authority') {
    throw new ApiError(403, 'You cannot modify this notification.');
  }

  if (!notif.readBy.includes(user.id)) {
    notif.readBy.push(user.id);
  }
  if (notif.recipientId === user.id) {
    notif.read = true;
  }

  return { ...notif, read: true };
}

function markAllNotificationsAsRead(user) {
  let updatedCount = 0;
  store.notifications.forEach((notif) => {
    const matches =
      (notif.recipientId && notif.recipientId === user.id) ||
      (!notif.recipientId && (notif.targetRole === 'all' || notif.targetRole === user.role));
    if (matches) {
      if (!notif.readBy.includes(user.id)) {
        notif.readBy.push(user.id);
        updatedCount += 1;
      }
      if (notif.recipientId === user.id && !notif.read) {
        notif.read = true;
      }
    }
  });
  return { updatedCount };
}

module.exports = {
  createNotification,
  getNotificationsForUser,
  markNotificationAsRead,
  markAllNotificationsAsRead,
};
