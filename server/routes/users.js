const express = require('express');
const router = express.Router();
const authService = require('../auth');
const { authMiddleware, requireAuth } = require('../auth');

router.get('/profile', authMiddleware, requireAuth, (req, res) => {
  res.json({ success: true, user: authService.getProfile(req.user.id) });
});

router.put('/profile', authMiddleware, requireAuth, (req, res) => {
  const result = authService.updateProfile(req.user.id, req.body);
  if (!result.success) return res.status(400).json(result);
  res.json(result);
});

module.exports = router;