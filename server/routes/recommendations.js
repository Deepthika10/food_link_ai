const express = require('express');
const router = express.Router();
const recommendationsService = require('../services/recommendations');
const { authMiddleware, requireAuth, requireRole } = require('../auth');

// Get intelligent donation matches for an NGO.
router.get('/', authMiddleware, requireAuth, requireRole('ngo'), (req, res) => {
  const recommendations = recommendationsService.getRecommendationsForNgo(req.user.id);
  res.json({
    success: true,
    count: recommendations.length,
    recommendations
  });
});

module.exports = router;
