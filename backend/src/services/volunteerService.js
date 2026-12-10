const { VolunteerProfile, Assignment, AuditLog } = require('../models');
const { createVolunteerProfileRecord } = require('../models/VolunteerProfile.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const { cleanDoc, cleanDocs } = require('../utils/modelHelpers');
const ApiError = require('../utils/ApiError');

function escapeRegex(str) {
  return str.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

async function registerVolunteerProfile(payload, user) {
  const existing = await VolunteerProfile.findOne({
    $or: [{ userId: user.id }, { email: user.email.toLowerCase() }],
  }).lean();

  if (existing) {
    return updateVolunteerProfile(existing.id, payload, user);
  }

  const profileData = createVolunteerProfileRecord({
    id: user.id,
    userId: user.id,
    name: payload.name || user.name,
    email: user.email,
    phone: payload.phone || user.phone || '',
    skills: payload.skills || [],
    serviceArea: payload.serviceArea || payload.location || 'General District',
    location: payload.location || payload.serviceArea || 'Unspecified',
    availability: typeof payload.availability === 'boolean' ? payload.availability : true,
    transport: Boolean(payload.transport),
    languages: payload.languages,
    maxDistance: payload.maxDistance,
    experience: payload.experience,
  });

  const created = await VolunteerProfile.create(profileData);
  return cleanDoc(created);
}

async function getVolunteerProfiles(filters = {}, user) {
  const query = {};

  if (user.role === ROLES.VOLUNTEER) {
    query.$or = [
      { userId: user.id },
      { id: user.id },
      { email: user.email.toLowerCase() },
    ];
  }

  if (filters.search) {
    const safeRegex = new RegExp(escapeRegex(String(filters.search)), 'i');
    const searchClause = [
      { name: safeRegex },
      { serviceArea: safeRegex },
      { location: safeRegex },
    ];
    if (query.$or) {
      query.$and = [{ $or: query.$or }, { $or: searchClause }];
      delete query.$or;
    } else {
      query.$or = searchClause;
    }
  }

  if (filters.skill && filters.skill !== 'all') {
    query.skills = new RegExp(escapeRegex(String(filters.skill)), 'i');
  }

  if (filters.available === 'true') {
    query.availability = true;
  }

  const docs = await VolunteerProfile.find(query).sort({ createdAt: -1 }).lean();
  return cleanDocs(docs);
}

async function getVolunteerById(id, user) {
  const vol = await VolunteerProfile.findOne({
    $or: [{ id }, { userId: id }],
  }).lean();

  if (!vol) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }
  if (user.role === ROLES.VOLUNTEER && vol.userId !== user.id && vol.id !== user.id) {
    throw new ApiError(403, 'You can only view your own volunteer profile.');
  }
  return cleanDoc(vol);
}

async function updateVolunteerProfile(id, payload, user) {
  const existing = await VolunteerProfile.findOne({
    $or: [{ id }, { userId: id }],
  }).lean();

  if (!existing) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }
  if (user.role === ROLES.VOLUNTEER && existing.userId !== user.id && existing.id !== user.id) {
    throw new ApiError(403, 'You can only update your own volunteer profile.');
  }

  const patch = { updatedAt: new Date().toISOString() };
  if (Array.isArray(payload.skills)) patch.skills = payload.skills;
  if (payload.serviceArea !== undefined) patch.serviceArea = payload.serviceArea;
  if (payload.location !== undefined) patch.location = payload.location;
  if (payload.transport !== undefined) patch.transport = Boolean(payload.transport);
  if (Array.isArray(payload.languages)) patch.languages = payload.languages;
  if (payload.maxDistance !== undefined) patch.maxDistance = Number(payload.maxDistance);
  if (payload.experience !== undefined) patch.experience = payload.experience;
  if (payload.availability !== undefined) patch.availability = Boolean(payload.availability);

  const updated = await VolunteerProfile.findOneAndUpdate(
    { id: existing.id },
    { $set: patch },
    { returnDocument: 'after' }
  ).lean();

  return cleanDoc(updated);
}

async function updateVolunteerAvailability(id, availability, user) {
  const existing = await VolunteerProfile.findOne({
    $or: [{ id }, { userId: id }],
  }).lean();

  if (!existing) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }
  if (user.role === ROLES.VOLUNTEER && existing.userId !== user.id && existing.id !== user.id) {
    throw new ApiError(403, 'You can only update your own availability.');
  }

  const nextAvailability =
    typeof availability === 'boolean' ? availability : !existing.availability;

  const updated = await VolunteerProfile.findOneAndUpdate(
    { id: existing.id },
    {
      $set: {
        availability: nextAvailability,
        updatedAt: new Date().toISOString(),
      },
    },
    { returnDocument: 'after' }
  ).lean();

  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: 'Volunteer Availability Updated',
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `${existing.name} availability set to ${nextAvailability ? 'ACTIVE' : 'PAUSED'}`,
      entityId: existing.id,
      entityType: 'volunteer',
    })
  );

  return cleanDoc(updated);
}

async function verifyVolunteerCredentials(id, credentialType, user) {
  const existing = await VolunteerProfile.findOne({
    $or: [{ id }, { userId: id }],
  }).lean();

  if (!existing) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }

  const patch = {
    verificationStatus: 'verified',
    updatedAt: new Date().toISOString(),
  };
  if (credentialType === 'identity') patch.identityVerified = true;
  if (credentialType === 'skills') patch.skillsVerified = true;
  if (credentialType === 'certificates') patch.certificatesVerified = true;

  const updated = await VolunteerProfile.findOneAndUpdate(
    { id: existing.id },
    { $set: patch },
    { returnDocument: 'after' }
  ).lean();

  await AuditLog.create(
    createAuditEntryRecord({
      id: generateId('GLOG'),
      action: `Volunteer Verified: ${credentialType.toUpperCase()}`,
      actorId: user.id,
      actorName: user.name,
      actorRole: user.role,
      details: `Credentials verified for volunteer ${existing.name}`,
      entityId: existing.id,
      entityType: 'volunteer',
    })
  );

  return cleanDoc(updated);
}

async function getVolunteerAssignments(id, user) {
  const vol = await getVolunteerById(id, user);
  const docs = await Assignment.find({
    volunteerId: { $in: [vol.id, vol.userId] },
  })
    .sort({ assignedDate: -1 })
    .lean();
  return cleanDocs(docs);
}

module.exports = {
  registerVolunteerProfile,
  getVolunteerProfiles,
  getVolunteerById,
  updateVolunteerProfile,
  updateVolunteerAvailability,
  verifyVolunteerCredentials,
  getVolunteerAssignments,
};
