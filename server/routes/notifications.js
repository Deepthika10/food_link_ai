const express = require('express');
const router = express.Router();
const notifService = require('../services/notifications');
const { authMiddleware, requireAuth } = require('../auth');

// Get the user's notifications and unread counter.
router.get('/', authMiddleware, requireAuth, (req, res) => {
  const notifications = notifService.getNotificationsForUser(req.user.id);
  const unreadCount = notifService.getUnreadCount(req.user.id);
  res.json({
    success: true,
    unread_count: unreadCount,
    notifications
  });
});

// Mark a specific notification as read.
router.post('/:id/read', authMiddleware, requireAuth, (req, res) => {
  const result = notifService.markAsRead(Number(req.params.id), req.user.id);
  res.json(result);
});

router.patch('/:id/read', authMiddleware, requireAuth, (req, res) => {
  const result = notifService.markAsRead(Number(req.params.id), req.user.id);
  res.json(result);
});

// Mark all notifications as read.
router.post('/read-all', authMiddleware, requireAuth, (req, res) => {
  const result = notifService.markAllAsRead(req.user.id);
  res.json(result);
});

router.patch('/read-all', authMiddleware, requireAuth, (req, res) => {
  const result = notifService.markAllAsRead(req.user.id);
  res.json(result);
});

module.exports = router;
