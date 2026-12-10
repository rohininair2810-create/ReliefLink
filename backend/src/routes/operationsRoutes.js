const express = require('express');
const operationsController = require('../controllers/operationsController');
const { authenticate } = require('../middleware/authMiddleware');
const { authorizeRoles } = require('../middleware/roleMiddleware');
const { validateBody, isNonEmptyString, isPositiveNumber } = require('../middleware/validateMiddleware');
const { ROLES } = require('../config/roles');

const router = express.Router();

function validateInventoryCreate(body) {
  const errors = [];
  if (!isNonEmptyString(body.name)) errors.push('Item name is required.');
  if (!isNonEmptyString(body.category)) errors.push('Category is required.');
  if (!isPositiveNumber(Number(body.totalStock))) errors.push('totalStock must be positive.');
  return errors;
}

function validateAllocate(body) {
  const errors = [];
  if (!isNonEmptyString(body.incidentId)) errors.push('incidentId is required.');
  if (!isPositiveNumber(Number(body.quantity))) errors.push('quantity must be positive.');
  return errors;
}

function validateDelivery(body) {
  const errors = [];
  if (!isPositiveNumber(Number(body.deliveredQuantity))) {
    errors.push('deliveredQuantity must be positive.');
  }
  return errors;
}

function validateAnnouncement(body) {
  const errors = [];
  if (!isNonEmptyString(body.title)) errors.push('Announcement title is required.');
  if (!isNonEmptyString(body.message)) errors.push('Announcement message is required.');
  return errors;
}

router.use(authenticate);

router.get('/operations/bootstrap', operationsController.getBootstrap);

router.get('/inventory', authorizeRoles(ROLES.AUTHORITY), operationsController.getInventory);
router.post(
  '/inventory',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateInventoryCreate),
  operationsController.createInventoryItem
);
router.post(
  '/inventory/:id/allocate',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateAllocate),
  operationsController.allocateInventory
);

router.get('/distributions', authorizeRoles(ROLES.AUTHORITY), operationsController.getDistributions);
router.patch(
  '/distributions/:id/deliver',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateDelivery),
  operationsController.confirmDelivery
);

router.get('/facilities', operationsController.getFacilities);
router.get('/ngos', operationsController.getNGOs);

router.get('/announcements', operationsController.getAnnouncements);
router.post(
  '/announcements',
  authorizeRoles(ROLES.AUTHORITY),
  validateBody(validateAnnouncement),
  operationsController.createAnnouncement
);
router.delete('/announcements/:id', authorizeRoles(ROLES.AUTHORITY), operationsController.deleteAnnouncement);

router.get('/audit-logs', authorizeRoles(ROLES.AUTHORITY), operationsController.getAuditLogs);

module.exports = router;
