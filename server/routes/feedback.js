const express = require('express');
const router = express.Router();
const feedbackService = require('../services/feedback');
const { authMiddleware, requireAuth } = require('../auth');

// Submit rating and written feedback.
router.post('/', authMiddleware, requireAuth, (req, res) => {
  const result = feedbackService.submitFeedback(req.user.id, req.body);
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  res.status(201).json(result);
});

// Get feedback for a completed donation.
router.get('/donation/:id', authMiddleware, requireAuth, (req, res) => {
  const donationId = Number(req.params.id);
  const feedbacks = feedbackService.getDonationFeedbacks(donationId);
  res.json({ success: true, feedbacks });
});

router.get('/my', authMiddleware, requireAuth, (req, res) => {
  const feedbacks = feedbackService.getMyFeedback(req.user.id);
  res.json({ success: true, feedbacks });
});

module.exports = router;
