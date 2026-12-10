const express = require('express');
const reportController = require('../controllers/reportController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateBody, isNonEmptyString } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');
const { DISASTER_TYPES } = require('../models/DisasterReport.model');

const router = express.Router();

function validateCreateReport(body) {
  const errors = [];
  if (!isNonEmptyString(body.disasterType) || !DISASTER_TYPES.includes(body.disasterType)) {
    errors.push(`disasterType must be one of: ${DISASTER_TYPES.join(', ')}`);
  }
  if (!body.location || !isNonEmptyString(body.location.address) || !isNonEmptyString(body.location.locality)) {
    errors.push('Location address and locality are required.');
  }
  return errors;
}

function validateNote(body) {
  const errors = [];
  if (!isNonEmptyString(body.note)) errors.push('Note text is required.');
  return errors;
}

router.use(authenticate);

router.post(
  '/',
  authorizeRoles(ROLES.VICTIM, ROLES.AUTHORITY),
  validateBody(validateCreateReport),
  reportController.createReport
);

router.get(
  '/',
  authorizeRoles(ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.AUTHORITY),
  reportController.getReports
);

router.get(
  '/:id',
  authorizeRoles(ROLES.VICTIM, ROLES.VOLUNTEER, ROLES.AUTHORITY),
  reportController.getReportById
);

router.put(
  '/:id',
  authorizeRoles(ROLES.VICTIM, ROLES.AUTHORITY),
  reportController.updateReport
);

router.patch(
  '/:id',
  authorizeRoles(ROLES.VICTIM, ROLES.AUTHORITY),
  reportController.updateReport
);

router.post(
  '/:id/notes',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateNote),
  reportController.addNote
);

router.delete(
  '/:id',
  authorizeRoles(ROLES.AUTHORITY),
  reportController.deleteReport
);

module.exports = router;
