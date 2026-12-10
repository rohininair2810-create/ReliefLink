const bcrypt = require('bcrypt');
const mongoose = require('mongoose');
const env = require('../config/env');
const { ROLES, SELF_REGISTER_ROLES } = require('../config/roles');
const { User, VolunteerProfile, AuditLog } = require('../models');
const { createUserRecord, sanitizeUser } = require('../models/User.model');
const { createVolunteerProfileRecord } = require('../models/VolunteerProfile.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { generateId } = require('../utils/idGenerator');
const { signToken } = require('../utils/jwt');
const ApiError = require('../utils/ApiError');

async function registerUser(payload) {
  const email = payload.email.trim().toLowerCase();
  const role = payload.role;

  if (role === ROLES.AUTHORITY) {
    throw new ApiError(
      403,
      'Authority accounts require admin provisioning. Self-registration is disabled.'
    );
  }

  if (!SELF_REGISTER_ROLES.includes(role)) {
    throw new ApiError(
      400,
      `Unsupported role '${role}'. Allowed registration roles: ${SELF_REGISTER_ROLES.join(', ')}.`
    );
  }

  const existing = await User.findOne({ email }).lean();
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(payload.password, env.bcryptRounds);
  const rolePrefix =
    role === ROLES.VICTIM ? 'V' : role === ROLES.VOLUNTEER ? 'VOL' : 'D';
  const userId = generateId(rolePrefix);

  const newUserData = createUserRecord({
    id: userId,
    name: payload.name,
    email,
    phone: payload.phone || '',
    passwordHash,
    role,
    address: payload.address,
    organisation: payload.organisation,
  });

  const session = await mongoose.startSession();
  let createdUser;
  try {
    await session.withTransaction(async () => {
      const [userDoc] = await User.create([newUserData], { session });
      createdUser = userDoc;

      if (role === ROLES.VOLUNTEER) {
        const volProfile = createVolunteerProfileRecord({
          id: userId,
          userId,
          name: newUserData.name,
          email: newUserData.email,
          phone: newUserData.phone,
          skills: payload.skills || [],
          serviceArea: payload.serviceArea || payload.location || 'General District',
          location: payload.location || payload.serviceArea || 'Unspecified',
          availability:
            typeof payload.available === 'boolean'
              ? payload.available
              : payload.availability ?? true,
          transport: payload.transport,
          languages: payload.languages,
          maxDistance: payload.maxDistance,
          experience: payload.experience,
        });
        await VolunteerProfile.create([volProfile], { session });
      }

      await AuditLog.create(
        [
          createAuditEntryRecord({
            id: generateId('GLOG'),
            action: 'User Registered',
            actorId: newUserData.id,
            actorName: newUserData.name,
            actorRole: newUserData.role,
            details: `New ${newUserData.role} account created (${newUserData.email})`,
            entityId: newUserData.id,
            entityType: 'user',
          }),
        ],
        { session }
      );
    });
  } finally {
    await session.endSession();
  }

  const safeUser = sanitizeUser(createdUser);
  const token = signToken({
    id: safeUser.id,
    email: safeUser.email,
    role: safeUser.role,
  });
  return { user: safeUser, token };
}

async function loginUser({ email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = await User.findOne({ email: normalizedEmail })
    .select('+passwordHash')
    .lean();

  if (!user) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  const passwordMatches = await bcrypt.compare(password, user.passwordHash);
  if (!passwordMatches) {
    throw new ApiError(401, 'Invalid email or password.');
  }

  if (role && user.role !== role) {
    throw new ApiError(
      403,
      `This account is registered under the '${user.role}' portal, not '${role}'.`
    );
  }

  const safeUser = sanitizeUser(user);
  const token = signToken({
    id: safeUser.id,
    email: safeUser.email,
    role: safeUser.role,
  });
  return { user: safeUser, token };
}

async function getAuthenticatedUser(userId) {
  const user = await User.findOne({ id: userId }).lean();
  if (!user) {
    throw new ApiError(404, 'User not found.');
  }
  return sanitizeUser(user);
}

module.exports = {
  registerUser,
  loginUser,
  getAuthenticatedUser,
};
