const ApiError = require('../utils/ApiError');
const { verifyToken } = require('../utils/jwt');
const { User } = require('../models');
const { sanitizeUser } = require('../models/User.model');

async function resolveUserFromToken(token) {
  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      throw new ApiError(401, 'Session expired. Please sign in again.');
    }
    throw new ApiError(401, 'Invalid authentication token.');
  }

  const user = await User.findOne({ id: decoded.id }).lean();
  if (!user) {
    throw new ApiError(401, 'User account associated with token no longer exists.');
  }

  return sanitizeUser(user);
}

/**
 * Verifies the Bearer JWT token and attaches the sanitized user object to req.user.
 */
async function authenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader || !authHeader.startsWith('Bearer ')) {
      return next(new ApiError(401, 'Authentication required. Missing Bearer token.'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      return next(new ApiError(401, 'Authentication required. Empty token.'));
    }

    req.user = await resolveUserFromToken(token);
    return next();
  } catch (err) {
    return next(err);
  }
}

/**
 * Attaches req.user if a valid Bearer token is provided; sets req.user = null for guests.
 * Still rejects malformed or expired tokens if an Authorization header was sent.
 */
async function optionalAuthenticate(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (!authHeader) {
      req.user = null;
      return next();
    }

    if (!authHeader.startsWith('Bearer ')) {
      return next(new ApiError(401, 'Invalid authorization header format. Expected Bearer token.'));
    }

    const token = authHeader.slice(7).trim();
    if (!token) {
      req.user = null;
      return next();
    }

    req.user = await resolveUserFromToken(token);
    return next();
  } catch (err) {
    return next(err);
  }
}

module.exports = {
  authenticate,
  optionalAuthenticate,
};
