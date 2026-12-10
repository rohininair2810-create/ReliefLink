const express = require('express');
const volunteerController = require('../controllers/volunteerController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateBody, isNonEmptyString } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

function validateVerify(body) {
  const errors = [];
  if (!['identity', 'skills', 'certificates'].includes(body.credentialType)) {
    errors.push('credentialType must be identity, skills, or certificates.');
  }
  return errors;
}

function validateVolunteerProfile(body) {
  const errors = [];
  if (body.serviceArea !== undefined && !isNonEmptyString(body.serviceArea)) {
    errors.push('serviceArea cannot be empty.');
  }
  return errors;
}

router.use(authenticate);

router.post(
  '/',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  validateBody(validateVolunteerProfile),
  volunteerController.registerProfile
);

router.get(
  '/',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  volunteerController.getVolunteers
);

router.get(
  '/:id',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  volunteerController.getVolunteerById
);

router.patch(
  '/:id/availability',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  volunteerController.updateAvailability
);

router.patch(
  '/:id/verify',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateVerify),
  volunteerController.verifyCredentials
);

router.get(
  '/:id/assignments',
  authorizeRoles(ROLES.VOLUNTEER, ROLES.AUTHORITY),
  volunteerController.getVolunteerAssignments
);

module.exports = router;
