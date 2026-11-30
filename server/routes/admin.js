const express = require('express');
const router = express.Router();
const adminService = require('../services/admin');
const { authMiddleware, requireAuth, requireRole } = require('../auth');

// Centralized monitoring dashboard for administrators.
router.get('/dashboard', authMiddleware, requireAuth, requireRole('admin'), (req, res) => {
  const filters = {
    status: req.query.status,
    category: req.query.category,
    date: req.query.date,
    search: req.query.search
  };
  const data = adminService.getAdminDashboard(filters);
  res.json({ success: true, ...data });
});

// Get activities requiring attention and delayed donations.
router.get('/delayed', authMiddleware, requireAuth, requireRole('admin'), (req, res) => {
  const delayed = adminService.getDelayedActivities();
  res.json({ success: true, count: delayed.length, delayed_donations: delayed });
});

router.get('/delayed-donations', authMiddleware, requireAuth, requireRole('admin'), (req, res) => {
  const delayed = adminService.getDelayedActivities();
  res.json({ success: true, count: delayed.length, delayed_donations: delayed });
});

// User management.
router.get('/users', authMiddleware, requireAuth, requireRole('admin'), (req, res) => {
  const users = adminService.getAllUsers();
  res.json({ success: true, count: users.length, users });
});

// Visual analytics data.
router.get('/analytics', authMiddleware, requireAuth, requireRole('admin'), (req, res) => {
  const analytics = adminService.getAdminAnalytics();
  res.json({ success: true, ...analytics });
});

router.get('/feedback', authMiddleware, requireAuth, requireRole('admin'), (req, res) => {
  const feedback = adminService.getFeedbackOverview();
  res.json({ success: true, count: feedback.length, feedback });
});

// Donations list with filtering.
router.get('/donations', authMiddleware, requireAuth, requireRole('admin'), (req, res) => {
  const filters = {
    status: req.query.status,
    category: req.query.category,
    date: req.query.date,
    search: req.query.search
  };
  const data = adminService.getAdminDashboard(filters);
  res.json({ success: true, count: data.donations.length, donations: data.donations });
});

module.exports = router;
