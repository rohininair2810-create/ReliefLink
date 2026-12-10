const asyncHandler = require('../utils/asyncHandler');
const donationService = require('../services/donationService');

const createDonation = asyncHandler(async (req, res) => {
  const donation = donationService.createDonation(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Donation recorded successfully.',
    data: donation,
  });
});

const getDonations = asyncHandler(async (req, res) => {
  const donations = donationService.getDonations(req.query, req.user);
  res.status(200).json({
    success: true,
    count: donations.length,
    data: donations,
  });
});

const getDonationById = asyncHandler(async (req, res) => {
  const donation = donationService.getDonationById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: donation,
  });
});

const trackDonation = asyncHandler(async (req, res) => {
  const tracking = donationService.trackDonation(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: tracking,
  });
});

const updateDonationStatus = asyncHandler(async (req, res) => {
  const result = donationService.updateDonationStatus(req.params.id, req.body, req.user);
  res.status(200).json({
    success: true,
    message: 'Donation status updated.',
    data: result,
  });
});

module.exports = {
  createDonation,
  getDonations,
  getDonationById,
  trackDonation,
  updateDonationStatus,
};
