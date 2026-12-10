const express = require('express');
const assignmentController = require('../controllers/assignmentController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateBody, isNonEmptyString } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');
const { ASSIGNMENT_STATUSES } = require('../models/Assignment.model');

const router = express.Router();

function validateCreateAssignment(body) {
  const errors = [];
  if (!isNonEmptyString(body.volunteerId)) errors.push('volunteerId is required.');
  if (!isNonEmptyString(body.incidentId)) errors.push('incidentId is required.');
  if (!isNonEmptyString(body.taskCategory)) errors.push('taskCategory is required.');
  if (!isNonEmptyString(body.taskObjective)) errors.push('taskObjective is required.');
  return errors;
}

function validateUpdateStatus(body) {
  const errors = [];
  if (!isNonEmptyString(body.status) || !ASSIGNMENT_STATUSES.includes(body.status)) {
    errors.push(`status must be one of: ${ASSIGNMENT_STATUSES.join(', ')}`);
  }
  return errors;
}

router.use(authenticate);

router.post(
  '/',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateCreateAssignment),
  assignmentController.createAssignment
);

router.get(
  '/',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  assignmentController.getAssignments
);

router.get(
  '/:id',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  assignmentController.getAssignmentById
);

router.patch(
  '/:id/status',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  validateBody(validateUpdateStatus),
  assignmentController.updateAssignmentStatus
);

module.exports = router;
