const express = require('express');
const authRoutes = require('./authRoutes');
const userRoutes = require('./userRoutes');
const reportRoutes = require('./reportRoutes');
const requestRoutes = require('./requestRoutes');
const volunteerRoutes = require('./volunteerRoutes');
const assignmentRoutes = require('./assignmentRoutes');
const donationRoutes = require('./donationRoutes');
const notificationRoutes = require('./notificationRoutes');
const operationsRoutes = require('./operationsRoutes');

const router = express.Router();

router.get('/health', (req, res) => {
  res.status(200).json({
    success: true,
    service: 'ReliefLink API',
    phase: 'Phase 1 (In-Memory Store)',
    timestamp: new Date().toISOString(),
  });
});

router.use('/auth', authRoutes);
router.use('/users', userRoutes);
router.use('/reports', reportRoutes);
router.use('/requests', requestRoutes);
router.use('/volunteers', volunteerRoutes);
router.use('/assignments', assignmentRoutes);
router.use('/donations', donationRoutes);
router.use('/notifications', notificationRoutes);
router.use('/', operationsRoutes);

module.exports = router;
