const asyncHandler = require('../utils/asyncHandler');
const volunteerService = require('../services/volunteerService');

const registerProfile = asyncHandler(async (req, res) => {
  const profile = volunteerService.registerVolunteerProfile(req.body, req.user);
  res.status(201).json({
    success: true,
    message: 'Volunteer profile saved.',
    data: profile,
  });
});

const getVolunteers = asyncHandler(async (req, res) => {
  const volunteers = volunteerService.getVolunteerProfiles(req.query, req.user);
  res.status(200).json({
    success: true,
    count: volunteers.length,
    data: volunteers,
  });
});

const getVolunteerById = asyncHandler(async (req, res) => {
  const volunteer = volunteerService.getVolunteerById(req.params.id, req.user);
  res.status(200).json({
    success: true,
    data: volunteer,
  });
});

const updateAvailability = asyncHandler(async (req, res) => {
  const updated = volunteerService.updateVolunteerAvailability(
    req.params.id,
    req.body?.availability,
    req.user
  );
  res.status(200).json({
    success: true,
    message: 'Volunteer availability updated.',
    data: updated,
  });
});

const verifyCredentials = asyncHandler(async (req, res) => {
  const updated = volunteerService.verifyVolunteerCredentials(
    req.params.id,
    req.body.credentialType,
    req.user
  );
  res.status(200).json({
    success: true,
    message: 'Volunteer credentials verified.',
    data: updated,
  });
});

const getVolunteerAssignments = asyncHandler(async (req, res) => {
  const assignments = volunteerService.getVolunteerAssignments(req.params.id, req.user);
  res.status(200).json({
    success: true,
    count: assignments.length,
    data: assignments,
  });
});

module.exports = {
  registerProfile,
  getVolunteers,
  getVolunteerById,
  updateAvailability,
  verifyCredentials,
  getVolunteerAssignments,
};
