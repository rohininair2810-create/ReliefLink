const express = require('express');
const { isDBReady } = require('../config/db');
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

router.get('/health', async (_req, res) => {
  const dbReady = await isDBReady();
  if (!dbReady) {
    return res.status(503).json({
      success: false,
      service: 'ReliefLink API',
      database: 'unavailable',
      timestamp: new Date().toISOString(),
    });
  }

  return res.status(200).json({
    success: true,
    service: 'ReliefLink API',
    database: 'connected',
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
