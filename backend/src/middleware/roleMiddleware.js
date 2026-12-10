const ApiError = require('../utils/ApiError');

/**
 * Restricts route access to users whose role is included in allowedRoles.
 * Must be placed after authenticate middleware.
 */
function authorizeRoles(...allowedRoles) {
  return (req, res, next) => {
    if (!req.user) {
      return next(new ApiError(401, 'Authentication required.'));
    }
    if (!allowedRoles.includes(req.user.role)) {
      return next(
        new ApiError(
          403,
          `Access denied. Role '${req.user.role}' is not permitted to perform this action.`
        )
      );
    }
    return next();
  };
}

module.exports = {
  authorizeRoles,
};
