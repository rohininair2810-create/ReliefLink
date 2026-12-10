const asyncHandler = require('../utils/asyncHandler');
const operationsService = require('../services/operationsService');

const getBootstrap = asyncHandler(async (req, res) => {
  const data = await operationsService.getBootstrapData(req.user);
  res.status(200).json({ success: true, data });
});

const getInventory = asyncHandler(async (req, res) => {
  const data = await operationsService.getInventory();
  res.status(200).json({ success: true, count: data.length, data });
});

const createInventoryItem = asyncHandler(async (req, res) => {
  const data = await operationsService.createInventoryItem(req.body, req.user);
  res.status(201).json({ success: true, message: 'Inventory stock added.', data });
});

const allocateInventory = asyncHandler(async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key') || null;
  const data = await operationsService.allocateInventory(
    req.params.id,
    req.body,
    req.user,
    idempotencyKey
  );
  res.status(200).json({ success: true, message: 'Stock reserved and allocated.', data });
});

const getDistributions = asyncHandler(async (req, res) => {
  const data = await operationsService.getDistributions();
  res.status(200).json({ success: true, count: data.length, data });
});

const confirmDelivery = asyncHandler(async (req, res) => {
  const idempotencyKey = req.get('Idempotency-Key') || null;
  const data = await operationsService.confirmDistributionDelivery(
    req.params.id,
    req.body.deliveredQuantity,
    req.user,
    idempotencyKey
  );
  res.status(200).json({ success: true, message: 'Delivery confirmed.', data });
});

const getFacilities = asyncHandler(async (req, res) => {
  const data = await operationsService.getFacilities();
  res.status(200).json({ success: true, count: data.length, data });
});

const getNGOs = asyncHandler(async (req, res) => {
  const data = await operationsService.getNGOs();
  res.status(200).json({ success: true, count: data.length, data });
});

const getAnnouncements = asyncHandler(async (req, res) => {
  const data = await operationsService.getAnnouncements(req.user);
  res.status(200).json({ success: true, count: data.length, data });
});

const createAnnouncement = asyncHandler(async (req, res) => {
  const data = await operationsService.createAnnouncement(req.body, req.user);
  res.status(201).json({ success: true, message: 'Announcement published.', data });
});

const deleteAnnouncement = asyncHandler(async (req, res) => {
  const data = await operationsService.deleteAnnouncement(req.params.id, req.user);
  res.status(200).json({ success: true, message: 'Announcement deleted.', data });
});

const getAuditLogs = asyncHandler(async (req, res) => {
  const data = await operationsService.getAuditLogs();
  res.status(200).json({ success: true, count: data.length, data });
});

module.exports = {
  getBootstrap,
  getInventory,
  createInventoryItem,
  allocateInventory,
  getDistributions,
  confirmDelivery,
  getFacilities,
  getNGOs,
  getAnnouncements,
  createAnnouncement,
  deleteAnnouncement,
  getAuditLogs,
};
