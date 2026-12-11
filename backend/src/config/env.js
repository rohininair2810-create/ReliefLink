const path = require('path');
const dotenv = require('dotenv');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

const nodeEnv = process.env.NODE_ENV || 'development';
const rawJwtSecret = process.env.JWT_SECRET ? process.env.JWT_SECRET.trim() : '';

const INSECURE_DEFAULTS = new Set([
  'change_this_to_a_strong_random_secret_key',
  'change_this_to_a_strong_random_secret_key_min_32_chars',
  'relieflink_dev_fallback_secret',
]);

if (nodeEnv === 'production') {
  if (!rawJwtSecret || rawJwtSecret.length < 24 || INSECURE_DEFAULTS.has(rawJwtSecret)) {
    throw new Error('JWT_SECRET must be a strong, non-default secret (at least 24 characters) in production.');
  }
  if (!process.env.MONGODB_URI || !process.env.MONGODB_URI.trim()) {
    throw new Error('MONGODB_URI must be defined in production environment.');
  }
}

const env = {
  port: Number(process.env.PORT) || 5000,
  host: process.env.HOST || '0.0.0.0',
  nodeEnv,
  jwtSecret:
    rawJwtSecret ||
    (nodeEnv === 'test'
      ? 'relieflink_test_signing_secret_isolated_only'
      : 'relieflink_dev_fallback_secret'),
  jwtExpiresIn: process.env.JWT_EXPIRES_IN || '24h',
  corsOrigin: process.env.CORS_ORIGIN || 'http://localhost:5173',
  geminiApiKey: process.env.GEMINI_API_KEY?.trim() || '',
  geminiModel: process.env.GEMINI_MODEL?.trim() || '',
  bcryptRounds: Number(process.env.BCRYPT_ROUNDS) || 10,
  mongodbUri: process.env.MONGODB_URI ? process.env.MONGODB_URI.trim() : '',
  reportRateLimitWindowMs: Number(process.env.REPORT_RATE_LIMIT_WINDOW_MS) || 15 * 60 * 1000,
  reportRateLimitMax: Number(process.env.REPORT_RATE_LIMIT_MAX) || 30,
};

module.exports = env;
