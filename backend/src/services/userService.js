const { store } = require('../models/store');
const { sanitizeUser } = require('../models/User.model');
const { ROLES } = require('../config/roles');
const ApiError = require('../utils/ApiError');

function getUserProfile(userId) {
  const user = store.users.find((u) => u.id === userId);
  if (!user) {
    throw new ApiError(404, 'User profile not found.');
  }

  const safeUser = sanitizeUser(user);
  if (user.role === ROLES.VOLUNTEER) {
    const volunteerProfile = store.volunteerProfiles.find(
      (v) => v.userId === user.id || v.id === user.id
    );
    return { ...safeUser, volunteerProfile: volunteerProfile || null };
  }

  return safeUser;
}

function updateUserProfile(userId, updates) {
  const userIndex = store.users.findIndex((u) => u.id === userId);
  if (userIndex === -1) {
    throw new ApiError(404, 'User profile not found.');
  }

  const existing = store.users[userIndex];
  const allowedFields = ['name', 'phone', 'address', 'organisation', 'department', 'jurisdiction'];

  const updated = { ...existing, updatedAt: new Date().toISOString() };
  for (const field of allowedFields) {
    if (updates[field] !== undefined) {
      updated[field] = typeof updates[field] === 'string' ? updates[field].trim() : updates[field];
    }
  }

  store.users[userIndex] = updated;

  // Keep volunteer profile contact info in sync if applicable
  if (updated.role === ROLES.VOLUNTEER) {
    const volIndex = store.volunteerProfiles.findIndex(
      (v) => v.userId === updated.id || v.id === updated.id
    );
    if (volIndex !== -1) {
      store.volunteerProfiles[volIndex] = {
        ...store.volunteerProfiles[volIndex],
        name: updated.name,
        phone: updated.phone,
        location: updates.location ?? store.volunteerProfiles[volIndex].location,
        serviceArea: updates.serviceArea ?? store.volunteerProfiles[volIndex].serviceArea,
        skills: Array.isArray(updates.skills) ? updates.skills : store.volunteerProfiles[volIndex].skills,
        updatedAt: updated.updatedAt,
      };
    }
  }

  return getUserProfile(userId);
}

module.exports = {
  getUserProfile,
  updateUserProfile,
};
