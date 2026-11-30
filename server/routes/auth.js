const express = require('express');
const router = express.Router();
const authService = require('../auth');
const { authMiddleware, requireAuth } = require('../auth');
const { getUnreadCount } = require('../services/notifications');

const authCookieOptions = {
  httpOnly: true,
  sameSite: 'lax',
  secure: process.env.NODE_ENV === 'production',
  maxAge: 7 * 24 * 3600 * 1000
};

router.post('/login', (req, res) => {
  const { username, password } = req.body;
  const result = authService.loginUser(username, password);
  if (!result.success) {
    return res.status(401).json(result);
  }
  res.cookie('token', result.token, authCookieOptions);
  res.json(result);
});

router.post('/register', (req, res) => {
  const result = authService.registerUser(req.body);
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.cookie('token', result.token, authCookieOptions);
  res.status(201).json(result);
});

router.get('/me', authMiddleware, (req, res) => {
  if (!req.user) {
    return res.status(401).json({ success: false, user: null });
  }
  const profile = authService.getProfile(req.user.id);
  const unreadCount = getUnreadCount(req.user.id);
  res.json({ success: true, user: profile, unread_notifications: unreadCount });
});

router.get('/profile', authMiddleware, requireAuth, (req, res) => {
  const profile = authService.getProfile(req.user.id);
  res.json({ success: true, user: profile });
});

router.put('/profile', authMiddleware, requireAuth, (req, res) => {
  const result = authService.updateProfile(req.user.id, req.body);
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.json(result);
});

router.post('/switch-role', (req, res) => {
  const { role } = req.body;
  const result = authService.switchSeedRole(role);
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.cookie('token', result.token, authCookieOptions);
  res.json(result);
});

router.post('/logout', (req, res) => {
  res.clearCookie('token');
  res.json({ success: true, message: 'Signed out successfully' });
});

module.exports = router;
