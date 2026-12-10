const ApiError = require('../utils/ApiError');

/**
 * Middleware factory that executes a synchronous validator function against req.body.
 * Validator returns an array of error strings (empty array = valid).
 */
function validateBody(validatorFn) {
  return (req, res, next) => {
    const errors = validatorFn(req.body || {});
    if (Array.isArray(errors) && errors.length > 0) {
      return next(new ApiError(400, errors[0], errors));
    }
    return next();
  };
}

function isNonEmptyString(val) {
  return typeof val === 'string' && val.trim().length > 0;
}

function isValidEmail(val) {
  return typeof val === 'string' && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(val.trim());
}

function isPositiveNumber(val) {
  return typeof val === 'number' && Number.isFinite(val) && val > 0;
}

module.exports = {
  validateBody,
  isNonEmptyString,
  isValidEmail,
  isPositiveNumber,
};
