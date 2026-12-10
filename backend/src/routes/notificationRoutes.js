const express = require('express');
const notificationController = require('../controllers/notificationController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateBody, isNonEmptyString } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

function validateCreateNotification(body) {
  const errors = [];
  if (!isNonEmptyString(body.title)) errors.push('Notification title is required.');
  if (!isNonEmptyString(body.message)) errors.push('Notification message is required.');
  return errors;
}

router.use(authenticate);

router.post(
  '/',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateCreateNotification),
  notificationController.createNotification
);

router.get('/', notificationController.getNotifications);
router.patch('/read-all', notificationController.markAllAsRead);
router.patch('/:id/read', notificationController.markAsRead);

module.exports = router;
