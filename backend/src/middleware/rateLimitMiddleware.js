const { rateLimit } = require('express-rate-limit');
const env = require('../config/env');

function createReportRateLimiter(options = {}) {
  return rateLimit({
    windowMs: options.windowMs || env.reportRateLimitWindowMs,
    max: options.max || env.reportRateLimitMax,
    standardHeaders: true,
    legacyHeaders: false,
    handler(_req, res) {
      res.status(429).json({
        success: false,
        message: 'Too many emergency reports submitted from this IP. Please wait before trying again.',
      });
    },
  });
}

const reportSubmissionLimiter = createReportRateLimiter();

module.exports = {
  createReportRateLimiter,
  reportSubmissionLimiter,
};
