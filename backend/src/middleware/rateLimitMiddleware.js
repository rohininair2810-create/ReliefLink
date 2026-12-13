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

const translationLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 20,
  standardHeaders: true,
  legacyHeaders: false,
  keyGenerator(req) {
    return req.user?.id || req.ip;
  },
  handler(_req, res) {
    res.status(429).json({
      success: false,
      message: 'Too many translation requests. Please wait before trying again.',
    });
  },
});

const audioTranscriptionLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: 15,
  standardHeaders: true,
  legacyHeaders: false,
  handler(_req, res) {
    res.status(429).json({
      success: false,
      message: 'Too many audio transcription requests from this IP. Please wait before trying again.',
    });
  },
});

module.exports = {
  createReportRateLimiter,
  reportSubmissionLimiter,
  translationLimiter,
  audioTranscriptionLimiter,
};
