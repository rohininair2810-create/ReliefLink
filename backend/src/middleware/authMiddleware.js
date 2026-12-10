const ApiError = require('../utils/ApiError');
const { verifyToken } = require('../utils/jwt');
const { store } = require('../models/store');

/**
 * Verifies the Bearer JWT token and attaches the sanitized user object to req.user.
 */
function authenticate(req, res, next) {
  const authHeader = req.headers.authorization;
  if (!authHeader || !authHeader.startsWith('Bearer ')) {
    return next(new ApiError(401, 'Authentication required. Missing Bearer token.'));
  }

  const token = authHeader.slice(7).trim();
  if (!token) {
    return next(new ApiError(401, 'Authentication required. Empty token.'));
  }

  let decoded;
  try {
    decoded = verifyToken(token);
  } catch (err) {
    if (err.name === 'TokenExpiredError') {
      return next(new ApiError(401, 'Session expired. Please sign in again.'));
    }
    return next(new ApiError(401, 'Invalid authentication token.'));
  }

  const user = store.users.find((u) => u.id === decoded.id);
  if (!user) {
    return next(new ApiError(401, 'User account associated with token no longer exists.'));
  }

  const { passwordHash: _passwordHash, ...safeUser } = user;
  req.user = safeUser;
  return next();
}

module.exports = {
  authenticate,
};
