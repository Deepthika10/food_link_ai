const express = require('express');
const router = express.Router();
const tasksService = require('../services/tasks');
const { authMiddleware, requireAuth, requireRole } = require('../auth');

// Available collection tasks for volunteers.
router.get('/available', authMiddleware, requireAuth, requireRole('volunteer'), (req, res) => {
  const filters = {
    location: req.query.location,
    min_quantity: req.query.min_quantity
  };
  const tasks = tasksService.getAvailableTasks(filters);
  res.json({ success: true, tasks });
});

// Volunteer views assigned tasks.
router.get('/my', authMiddleware, requireAuth, requireRole('volunteer'), (req, res) => {
  const tasks = tasksService.getMyTasks(req.user.id);
  res.json({ success: true, tasks });
});

// Volunteer accepts a collection task.
router.post('/:id/accept', authMiddleware, requireAuth, requireRole('volunteer'), (req, res) => {
  const taskId = Number(req.params.id);
  const result = tasksService.acceptTask(req.user.id, taskId);
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  res.json(result);
});

// Volunteer updates task status.
router.post('/:id/status', authMiddleware, requireAuth, requireRole('volunteer'), (req, res) => {
  const taskId = Number(req.params.id);
  const { status } = req.body;
  const result = tasksService.updateTaskStatus(req.user.id, taskId, status);
  if (!result.success) {
    return res.status(result.status || 400).json(result);
  }
  res.json(result);
});

// Canonical aliases matching the public API contract.
router.patch('/:id/collect', authMiddleware, requireAuth, requireRole('volunteer'), (req, res) => {
  const result = tasksService.updateTaskStatus(req.user.id, Number(req.params.id), 'Collected');
  if (!result.success) return res.status(result.status || 400).json(result);
  res.json(result);
});

router.patch('/:id/deliver', authMiddleware, requireAuth, requireRole('volunteer'), (req, res) => {
  const result = tasksService.updateTaskStatus(req.user.id, Number(req.params.id), 'Delivered');
  if (!result.success) return res.status(result.status || 400).json(result);
  res.json(result);
});

module.exports = router;
