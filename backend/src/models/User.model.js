const { ALL_ROLES } = require('../config/roles');

/**
 * Future Mongoose Schema Blueprint for Phase 2 (MongoDB Atlas).
 */
const userSchemaDefinition = {
  id: { type: String, required: true, unique: true, index: true },
  name: { type: String, required: true, trim: true },
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  phone: { type: String, default: '' },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ALL_ROLES, required: true },
  address: { type: String },
  department: { type: String },
  jurisdiction: { type: String },
  organisation: { type: String },
  avatar: { type: String },
  createdAt: { type: Date, default: Date.now },
  updatedAt: { type: Date, default: Date.now },
};

function createUserRecord(data) {
  const now = new Date().toISOString();
  return {
    id: data.id,
    name: data.name.trim(),
    email: data.email.trim().toLowerCase(),
    phone: (data.phone || '').trim(),
    passwordHash: data.passwordHash,
    role: data.role,
    address: data.address || undefined,
    department: data.department || undefined,
    jurisdiction: data.jurisdiction || undefined,
    organisation: data.organisation || undefined,
    avatar: data.avatar || undefined,
    createdAt: data.createdAt || now,
    updatedAt: data.updatedAt || now,
  };
}

function sanitizeUser(user) {
  if (!user) return null;
  const { passwordHash: _passwordHash, ...safe } = user;
  return safe;
}

module.exports = {
  userSchemaDefinition,
  createUserRecord,
  sanitizeUser,
};
