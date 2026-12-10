const express = require('express');
const donationController = require('../controllers/donationController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateBody, isNonEmptyString, isPositiveNumber } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');
const { DONATION_TYPES } = require('../models/Donation.model');

const router = express.Router();

function validateCreateDonation(body) {
  const errors = [];
  if (!isNonEmptyString(body.type) || !DONATION_TYPES.includes(body.type)) {
    errors.push(`type must be one of: ${DONATION_TYPES.join(', ')}`);
  }
  if (body.type === 'monetary' && !isPositiveNumber(Number(body.amount))) {
    errors.push('Monetary donation amount must be greater than 0.');
  }
  if (body.type === 'material' && (!Array.isArray(body.items) || body.items.length === 0)) {
    errors.push('Material donation must include at least one item.');
  }
  return errors;
}

router.use(authenticate);

router.post(
  '/',
  authorizeRoles(ROLES.DONOR, ROLES.AUTHORITY),
  validateBody(validateCreateDonation),
  donationController.createDonation
);

router.get(
  '/',
  authorizeRoles(ROLES.DONOR, ROLES.AUTHORITY),
  donationController.getDonations
);

router.get(
  '/:id',
  authorizeRoles(ROLES.DONOR, ROLES.AUTHORITY),
  donationController.getDonationById
);

router.get(
  '/:id/track',
  authorizeRoles(ROLES.DONOR, ROLES.AUTHORITY),
  donationController.trackDonation
);

router.patch(
  '/:id/status',
  authorizeRoles(ROLES.AUTHORITY),
  donationController.updateDonationStatus
);

module.exports = router;
