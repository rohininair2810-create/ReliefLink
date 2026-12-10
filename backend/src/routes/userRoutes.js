const express = require('express');
const authController = require('../controllers/authController');
const userController = require('../controllers/userController');
const { authenticate } = require('../middleware/authMiddleware');
const { validateBody, isNonEmptyString, isValidEmail } = require('../middleware/validateMiddleware');

const router = express.Router();

function validateRegister(body) {
  const errors = [];
  if (!isNonEmptyString(body.name)) errors.push('Full name is required.');
  if (!isValidEmail(body.email)) errors.push('A valid email address is required.');
  if (typeof body.password !== 'string' || body.password.length < 6) {
    errors.push('Password must be at least 6 characters.');
  }
  if (!isNonEmptyString(body.role)) errors.push('User role is required.');
  return errors;
}

function validateLogin(body) {
  const errors = [];
  if (!isValidEmail(body.email)) errors.push('A valid email address is required.');
  if (!isNonEmptyString(body.password)) errors.push('Password is required.');
  return errors;
}

function validateProfileUpdate(body) {
  const errors = [];
  if (body.name !== undefined && !isNonEmptyString(body.name)) {
    errors.push('Name cannot be empty.');
  }
  return errors;
}

router.post('/register', validateBody(validateRegister), authController.register);
router.post('/login', validateBody(validateLogin), authController.login);
router.get('/profile', authenticate, userController.getProfile);
router.put('/profile', authenticate, validateBody(validateProfileUpdate), userController.updateProfile);

module.exports = router;
