const mongoose = require('mongoose');
const { applyCleanJsonTransform } = require('../utils/modelHelpers');

const volunteerProfileSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  userId: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, default: '' },
  role: { type: String, default: 'volunteer' },
  skills: { type: [String], default: [] },
  serviceArea: { type: String, default: 'General District' },
  location: { type: String, default: '' },
  availability: { type: Boolean, default: true },
  transport: { type: Boolean, default: false },
  languages: { type: [String], default: ['English', 'Hindi'] },
  maxDistance: { type: Number, default: 15 },
  experience: { type: String, default: '' },
  verificationStatus: {
    type: String,
    enum: ['pending', 'verified', 'rejected', 'unverified'],
    default: 'pending',
  },
  identityVerified: { type: Boolean, default: false },
  skillsVerified: { type: Boolean, default: false },
  certificatesVerified: { type: Boolean, default: false },
  assignments: { type: [String], default: [] },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

const volunteerProfileSchema = applyCleanJsonTransform(
  new mongoose.Schema(volunteerProfileSchemaDefinition, { collection: 'volunteerProfiles' })
);

const VolunteerProfile =
  mongoose.models.VolunteerProfile ||
  mongoose.model('VolunteerProfile', volunteerProfileSchema);

function createVolunteerProfileRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    userId: data.userId || data.id,
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    phone: (data.phone || '').trim(),
    role: 'volunteer',
    skills: Array.isArray(data.skills) ? data.skills : [],
    serviceArea: data.serviceArea || data.location || 'General District',
    location: data.location || data.serviceArea || 'Unspecified',
    availability:
      typeof data.availability === 'boolean' ? data.availability : Boolean(data.available ?? true),
    transport: Boolean(data.transport),
    languages:
      Array.isArray(data.languages) && data.languages.length > 0
        ? data.languages
        : ['English', 'Hindi'],
    maxDistance: Number(data.maxDistance) || 15,
    experience: data.experience || '',
    verificationStatus: data.verificationStatus || 'pending',
    identityVerified: Boolean(data.identityVerified),
    skillsVerified: Boolean(data.skillsVerified),
    certificatesVerified: Boolean(data.certificatesVerified),
    assignments: Array.isArray(data.assignments) ? data.assignments : [],
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  };
}

module.exports = {
  VolunteerProfile,
  volunteerProfileSchemaDefinition,
  createVolunteerProfileRecord,
};
