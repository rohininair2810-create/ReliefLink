const ApiError = require('../utils/ApiError');
const env = require('../config/env');

function notFoundHandler(req, res, next) {
  next(new ApiError(404, `Route not found: ${req.method} ${req.originalUrl}`));
}

function errorHandler(err, req, res, _next) {
  let statusCode = err.statusCode || 500;
  let message = err.message || 'Internal Server Error';
  let details = err.details || null;

  if (err.type === 'entity.too.large' || err.status === 413) {
    statusCode = 413;
    message = 'Request payload exceeds the maximum allowed size.';
  } else if (err instanceof SyntaxError && err.status === 400 && 'body' in err) {
    statusCode = 400;
    message = 'Malformed JSON request body.';
  } else if (err.name === 'ValidationError') {
    statusCode = 400;
    const msgs = Object.values(err.errors || {}).map((e) => e.message);
    message = msgs[0] || 'Validation failed.';
    details = msgs;
  } else if (err.name === 'CastError') {
    statusCode = 400;
    message = `Invalid value for field '${err.path}'.`;
  } else if (err.code === 11000) {
    statusCode = 409;
    const fields = Object.keys(err.keyPattern || {});
    message =
      fields.length > 0
        ? `A record with this ${fields.join(', ')} already exists.`
        : 'Duplicate record conflict.';
  } else if (typeof message === 'string' && message.startsWith('CORS policy blocked origin')) {
    statusCode = 403;
  }

  // Never leak MongoDB connection URIs or internal driver details
  if (statusCode >= 500 && env.nodeEnv === 'production') {
    message = 'Internal Server Error';
    details = null;
  }

  const response = {
    success: false,
    message,
  };

  if (details) {
    response.errors = details;
  }

  if (env.nodeEnv === 'development' && !err.isOperational && statusCode >= 500) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
}

module.exports = {
  notFoundHandler,
  errorHandler,
};
