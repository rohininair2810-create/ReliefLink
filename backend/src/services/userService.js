const { User, VolunteerProfile } = require('../models');
const { sanitizeUser } = require('../models/User.model');
const { ROLES } = require('../config/roles');
const { cleanDoc } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');

async function getUserProfile(userId) {
  const user = await User.findOne({ id: userId }).lean();
  if (!user) {
    throw new ApiError(404, 'User profile not found.');
  }

  const safeUser = sanitizeUser(user);
  if (user.role === ROLES.VOLUNTEER) {
    const volunteerProfile = await VolunteerProfile.findOne({
      $or: [{ userId: user.id }, { id: user.id }],
    }).lean();
    return { ...safeUser, volunteerProfile: cleanDoc(volunteerProfile) || null };
  }

  return safeUser;
}

async function updateUserProfile(userId, updates) {
  const existing = await User.findOne({ id: userId }).lean();
  if (!existing) {
    throw new ApiError(404, 'User profile not found.');
  }

  const allowedFields = [
    'name',
    'phone',
    'address',
    'organisation',
    'department',
    'jurisdiction',
  ];

  const now = new Date();
  const patch = { updatedAt: now };
  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      patch[field] =
        typeof updates[field] === 'string' ? updates[field].trim() : updates[field];
    }
  }

  const updated = await User.findOneAndUpdate(
    { id: userId },
    { $set: patch },
    { returnDocument: 'after' }
  ).lean();

  if (updated.role === ROLES.VOLUNTEER) {
    const volPatch = {
      name: updated.name,
      phone: updated.phone,
      updatedAt: now,
    };
    if (updates.location !== undefined) volPatch.location = updates.location;
    if (updates.serviceArea !== undefined) volPatch.serviceArea = updates.serviceArea;
    if (Array.isArray(updates.skills)) volPatch.skills = updates.skills;

    await VolunteerProfile.findOneAndUpdate(
      { $or: [{ userId: updated.id }, { id: updated.id }] },
      { $set: volPatch }
    );
  }

  return getUserProfile(userId);
}

module.exports = {
  getUserProfile,
  updateUserProfile,
};
