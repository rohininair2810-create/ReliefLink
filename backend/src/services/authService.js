const bcrypt = require('bcrypt');
const env = require('../config/env');
const { ROLES, SELF_REGISTER_ROLES } = require('../config/roles');
const { store } = require('../models/store');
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
    throw new ApiError(403, 'Authority accounts require admin provisioning. Self-registration is disabled.');
  }

  if (!SELF_REGISTER_ROLES.includes(role)) {
    throw new ApiError(400, `Unsupported role '${role}'. Allowed registration roles: ${SELF_REGISTER_ROLES.join(', ')}.`);
  }

  const existing = store.users.find((u) => u.email === email);
  if (existing) {
    throw new ApiError(409, 'An account with this email already exists.');
  }

  const passwordHash = await bcrypt.hash(payload.password, env.bcryptRounds);
  const rolePrefix = role === ROLES.VICTIM ? 'V' : role === ROLES.VOLUNTEER ? 'VOL' : 'D';
  const userId = generateId(rolePrefix);

  const newUser = createUserRecord({
    id: userId,
    name: payload.name,
    email,
    phone: payload.phone || '',
    passwordHash,
    role,
    address: payload.address,
    organisation: payload.organisation,
  });

  store.users.push(newUser);

  if (role === ROLES.VOLUNTEER) {
    const volProfile = createVolunteerProfileRecord({
      id: userId,
      userId,
      name: newUser.name,
      email: newUser.email,
      phone: newUser.phone,
      skills: payload.skills || [],
      serviceArea: payload.serviceArea || payload.location || 'General District',
      location: payload.location || payload.serviceArea || 'Unspecified',
      availability: typeof payload.available === 'boolean' ? payload.available : payload.availability ?? true,
      transport: payload.transport,
      languages: payload.languages,
      maxDistance: payload.maxDistance,
      experience: payload.experience,
    });
    store.volunteerProfiles.push(volProfile);
  }

  store.auditLogs.unshift(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'User Registered',
      actorId: newUser.id,
      actorName: newUser.name,
      actorRole: newUser.role,
      details: `New ${newUser.role} account created (${newUser.email})`,
      entityId: newUser.id,
      entityType: 'user',
    })
  );

  const token = signToken({ id: newUser.id, email: newUser.email, role: newUser.role });
  return { user: sanitizeUser(newUser), token };
}

async function loginUser({ email, password, role }) {
  const normalizedEmail = email.trim().toLowerCase();
  const user = store.users.find((u) => u.email === normalizedEmail);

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

  const token = signToken({ id: user.id, email: user.email, role: user.role });
  return { user: sanitizeUser(user), token };
}

function getAuthenticatedUser(userId) {
  const user = store.users.find((u) => u.id === userId);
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
