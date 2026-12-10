const express = require('express');
const requestController = require('../controllers/requestController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateBody, isNonEmptyString, isPositiveNumber } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');
const { RESOURCE_CATEGORIES, REQUEST_STATUSES } = require('../models/AssistanceRequest.model');

const router = express.Router();

function validateCreateRequest(body) {
  const errors = [];
  if (!isNonEmptyString(body.itemName)) errors.push('itemName is required.');
  if (!isNonEmptyString(body.category) || !RESOURCE_CATEGORIES.includes(body.category)) {
    errors.push(`category must be one of: ${RESOURCE_CATEGORIES.join(', ')}`);
  }
  if (!isPositiveNumber(Number(body.quantity))) {
    errors.push('quantity must be a positive number.');
  }
  return errors;
}

function validateStatusUpdate(body) {
  const errors = [];
  if (!isNonEmptyString(body.status) || !REQUEST_STATUSES.includes(body.status)) {
    errors.push(`status must be one of: ${REQUEST_STATUSES.join(', ')}`);
  }
  return errors;
}

router.use(authenticate);

router.post(
  '/',
  authorizeRoles(ROLES.VICTIM, ROLES.AUTHORITY),
  validateBody(validateCreateRequest),
  requestController.createRequest
);

router.get(
  '/',
  authorizeRoles(ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.AUTHORITY),
  requestController.getRequests
);

router.get(
  '/:id',
  authorizeRoles(ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.AUTHORITY),
  requestController.getRequestById
);

router.get(
  '/:id/track',
  authorizeRoles(ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.AUTHORITY),
  requestController.trackRequest
);

router.patch(
  '/:id/status',
  authorizeRoles(ROLES.AUTHORITY, ROLES.VOLUNTEER),
  validateBody(validateStatusUpdate),
  requestController.updateRequestStatus
);

module.exports = router;
