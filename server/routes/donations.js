const express = require('express');
const router = express.Router();
const donationsService = require('../services/donations');
const { authMiddleware, requireAuth, requireRole } = require('../auth');

router.post('/', authMiddleware, requireAuth, requireRole('donor'), (req, res) => {
  const result = donationsService.createDonation(req.user.id, req.body);
  if (!result.success) {
    return res.status(400).json(result);
  }
  res.status(201).json(result);
});

router.get('/available', authMiddleware, requireAuth, requireRole('ngo'), (req, res) => {
  const filters = {
    category: req.query.category,
    food_type: req.query.food_type,
    location: req.query.location,
    city: req.query.city,
    min_quantity: req.query.min_quantity,
    max_quantity: req.query.max_quantity,
    urgency: req.query.urgency,
    pickup_date: req.query.pickup_date,
    search: req.query.search
  };
  const donations = donationsService.getAvailableDonations(filters);
  res.json({ success: true, donations });
});

router.get('/my', authMiddleware, requireAuth, (req, res) => {
  const donations = donationsService.getMyDonations(req.user.id, req.user.role);
  res.json({ success: true, donations });
});

router.post('/:id/accept', authMiddleware, requireAuth, requireRole('ngo'), (req, res) => {
  const donationId = Number(req.params.id);
  const result = donationsService.acceptDonation(req.user.id, donationId);
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  res.json(result);
});

router.get('/:id/tracking', authMiddleware, requireAuth, (req, res) => {
  const donationId = Number(req.params.id);
  const result = donationsService.getDonationTracking(req.user.role === 'admin' ? null : req.user.id, donationId);
  if (!result.success) {
    return res.status(404).json(result);
  }
  res.json(result);
});

router.get('/:id/history', authMiddleware, requireAuth, (req, res) => {
  const donationId = Number(req.params.id);
  const result = donationsService.getDonationTracking(req.user.role === 'admin' ? null : req.user.id, donationId);
  if (!result.success) return res.status(404).json(result);
  res.json({ success: true, history: result.history || [] });
});

// Single donation details
router.get('/:id', authMiddleware, requireAuth, (req, res) => {
  const donationId = Number(req.params.id);
  const donation = donationsService.getDonationById(donationId);
  if (!donation) {
    return res.status(404).json({ success: false, message: 'Donation not found' });
  }
  const canView = req.user.role === 'admin'
    || donation.donor_id === req.user.id
    || donation.accepted_by_ngo_id === req.user.id
    || donation.assigned_volunteer_id === req.user.id;
  if (!canView) {
    return res.status(403).json({ success: false, message: 'You do not have access to this donation' });
  }
  res.json({ success: true, donation });
});

module.exports = router;
