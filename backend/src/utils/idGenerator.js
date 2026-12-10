const crypto = require('crypto');

function generateId(prefix) {
  const timePart = Date.now().toString(36).toUpperCase();
  const randomPart = crypto.randomBytes(3).toString('hex').toUpperCase();
  return `${prefix}-${timePart}${randomPart}`;
}

module.exports = {
  generateId,
};
