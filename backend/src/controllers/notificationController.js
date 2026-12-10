const asyncHandler = require('../utils/asyncHandler');
const notificationService = require('../services/notificationService');

const createNotification = asyncHandler(async (req, res) => {
  const notification = await notificationService.createNotification(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Notification created.',
    data: notification,
  });
});

const getNotifications = asyncHandler(async (req, res) => {
  const notifications = await notificationService.getNotificationsForUser(req.user, req.query);
  res.status(200).json({
    success: true,
    count: notifications.length,
    data: notifications,
  });
});

const markAsRead = asyncHandler(async (req, res) => {
  const notification = await notificationService.markNotificationAsRead(
    req.params.id,
    req.user
  );
  res.status(200).json({
    success: true,
    message: 'Notification marked as read.',
    data: notification,
  });
});

const markAllAsRead = asyncHandler(async (req, res) => {
  const result = await notificationService.markAllNotificationsAsRead(req.user);
  res.status(200).json({
    success: true,
    message: 'All notifications marked as read.',
    data: result,
  });
});

module.exports = {
  createNotification,
  getNotifications,
  markAsRead,
  markAllAsRead,
};
