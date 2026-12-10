const { store } = require('../models/store');
const { createVolunteerProfileRecord } = require('../models/VolunteerProfile.model');
const { createAuditEntryRecord } = require('../models/Operations.model');
const { ROLES } = require('../config/roles');
const { generateId } = require('../utils/idGenerator');
const ApiError = require('../utils/ApiError');

function registerVolunteerProfile(payload, user) {
  const existing = store.volunteerProfiles.find(
    (v) => v.userId === user.id || v.email === user.email
  );
  if (existing) {
    // Update existing profile instead of duplicating
    return updateVolunteerProfile(existing.id, payload, user);
  }

  const profile = createVolunteerProfileRecord({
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

  store.volunteerProfiles.push(profile);
  return profile;
}

function getVolunteerProfiles(filters = {}, user) {
  let list = store.volunteerProfiles;

  if (filters.search) {
    const q = filters.search.toLowerCase();
    list = list.filter(
      (v) =>
        v.name.toLowerCase().includes(q) ||
        v.serviceArea.toLowerCase().includes(q) ||
        v.location.toLowerCase().includes(q)
    );
  }
  if (filters.skill && filters.skill !== 'all') {
    const sk = filters.skill.toLowerCase();
    list = list.filter((v) => v.skills.some((s) => s.toLowerCase().includes(sk)));
  }
  if (filters.available === 'true') {
    list = list.filter((v) => v.availability === true);
  }

  // Volunteers see their own full profile; authorities see all
  if (user.role === ROLES.VOLUNTEER) {
    return list.filter((v) => v.userId === user.id || v.id === user.id || v.email === user.email);
  }

  return list;
}

function getVolunteerById(id, user) {
  const vol = store.volunteerProfiles.find((v) => v.id === id || v.userId === id);
  if (!vol) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }
  if (user.role === ROLES.VOLUNTEER && vol.userId !== user.id && vol.id !== user.id) {
    throw new ApiError(403, 'You can only view your own volunteer profile.');
  }
  return vol;
}

function updateVolunteerProfile(id, payload, user) {
  const idx = store.volunteerProfiles.findIndex((v) => v.id === id || v.userId === id);
  if (idx === -1) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }

  const existing = store.volunteerProfiles[idx];
  if (user.role === ROLES.VOLUNTEER && existing.userId !== user.id && existing.id !== user.id) {
    throw new ApiError(403, 'You can only update your own volunteer profile.');
  }

  const updated = {
    ...existing,
    skills: Array.isArray(payload.skills) ? payload.skills : existing.skills,
    serviceArea: payload.serviceArea ?? existing.serviceArea,
    location: payload.location ?? existing.location,
    transport: payload.transport !== undefined ? Boolean(payload.transport) : existing.transport,
    languages: Array.isArray(payload.languages) ? payload.languages : existing.languages,
    maxDistance: payload.maxDistance !== undefined ? Number(payload.maxDistance) : existing.maxDistance,
    experience: payload.experience ?? existing.experience,
    availability:
      payload.availability !== undefined ? Boolean(payload.availability) : existing.availability,
    updatedAt: new Date().toISOString(),
  };

  store.volunteerProfiles[idx] = updated;
  return updated;
}

function updateVolunteerAvailability(id, availability, user) {
  const idx = store.volunteerProfiles.findIndex((v) => v.id === id || v.userId === id);
  if (idx === -1) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }

  const existing = store.volunteerProfiles[idx];
  if (user.role === ROLES.VOLUNTEER && existing.userId !== user.id && existing.id !== user.id) {
    throw new ApiError(403, 'You can only update your own availability.');
  }

  const nextAvailability =
    typeof availability === 'boolean' ? availability : !existing.availability;

  const updated = {
    ...existing,
    availability: nextAvailability,
    updatedAt: new Date().toISOString(),
  };
  store.volunteerProfiles[idx] = updated;

  store.auditLogs.unshift(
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

  return updated;
}

function verifyVolunteerCredentials(id, credentialType, user) {
  const idx = store.volunteerProfiles.findIndex((v) => v.id === id || v.userId === id);
  if (idx === -1) {
    throw new ApiError(404, `Volunteer profile '${id}' not found.`);
  }

  const existing = store.volunteerProfiles[idx];
  const updated = {
    ...existing,
    identityVerified: credentialType === 'identity' ? true : existing.identityVerified,
    skillsVerified: credentialType === 'skills' ? true : existing.skillsVerified,
    certificatesVerified: credentialType === 'certificates' ? true : existing.certificatesVerified,
    verificationStatus: 'verified',
    updatedAt: new Date().toISOString(),
  };
  store.volunteerProfiles[idx] = updated;

  store.auditLogs.unshift(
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

  return updated;
}

function getVolunteerAssignments(id, user) {
  const vol = getVolunteerById(id, user);
  return store.assignments.filter((a) => a.volunteerId === vol.id || a.volunteerId === vol.userId);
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
