const asyncHandler = require('../utils/asyncHandler');
const requestService = require('../services/requestService');

const createRequest = asyncHandler(async (req, res) => {
  const request = await requestService.createAssistanceRequest(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Assistance request created successfully.',
    data: request,
  });
});

const getRequests = asyncHandler(async (req, res) => {
  const requests = await requestService.getAssistanceRequests(req.query, req.user);
  res.status(200).json({
    success: true,
    count: requests.length,
    data: requests,
  });
});

const getRequestById = asyncHandler(async (req, res) => {
  const request = await requestService.getAssistanceRequestById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: request,
  });
});

const updateRequestStatus = asyncHandler(async (req, res) => {
  const updated = await requestService.updateAssistanceRequestStatus(
    req.params.id,
    req.body,
    req.user
  );
  res.status(200).json({
    success: true,
    message: 'Assistance request status updated.',
    data: updated,
  });
});

const trackRequest = asyncHandler(async (req, res) => {
  const tracking = await requestService.trackAssistanceRequest(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: tracking,
  });
});

module.exports = {
  createRequest,
  getRequests,
  getRequestById,
  updateRequestStatus,
  trackRequest,
};
