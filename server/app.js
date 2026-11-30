const express = require('express');
const path = require('node:path');
const cookieParser = require('cookie-parser');

const authRoutes = require('./routes/auth');
const donationRoutes = require('./routes/donations');
const taskRoutes = require('./routes/tasks');
const recommendationRoutes = require('./routes/recommendations');
const notificationRoutes = require('./routes/notifications');
const adminRoutes = require('./routes/admin');
const feedbackRoutes = require('./routes/feedback');
const userRoutes = require('./routes/users');

function createApp() {
  const app = express();
  const allowedOrigins = new Set(
    (process.env.CORS_ORIGINS || 'http://localhost:3000,http://127.0.0.1:3000')
      .split(',')
      .map((origin) => origin.trim())
      .filter(Boolean)
  );

  // Middleware
  app.use(express.json());
  app.use(express.urlencoded({ extended: true }));
  app.use(cookieParser());

  // CORS for local development / testing
  app.use((req, res, next) => {
    const requestOrigin = req.headers.origin;
    if (requestOrigin && allowedOrigins.has(requestOrigin)) {
      res.setHeader('Access-Control-Allow-Origin', requestOrigin);
      res.setHeader('Vary', 'Origin');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
    res.setHeader('Access-Control-Allow-Credentials', 'true');
    if (req.method === 'OPTIONS') {
      return res.sendStatus(200);
    }
    next();
  });

  // Serve static assets from public directory
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Mount API routes
  app.use('/api/auth', authRoutes);
  app.use('/api/donations', donationRoutes);
  app.use('/api/tasks', taskRoutes);
  app.use('/api/recommendations', recommendationRoutes);
  app.use('/api/notifications', notificationRoutes);
  app.use('/api/admin', adminRoutes);
  app.use('/api/feedback', feedbackRoutes);
  app.use('/api/users', userRoutes);

  // Health check endpoint
  app.get('/api/health', (req, res) => {
    res.json({
      status: 'healthy',
      app: 'FoodLink AI',
      timestamp: new Date().toISOString()
    });
  });

  // Fallback to index.html for SPA routing
  app.use((req, res, next) => {
    if (req.path.startsWith('/api')) {
      return res.status(404).json({ success: false, message: 'API endpoint not found' });
    }
    const indexPath = path.join(__dirname, '..', 'public', 'index.html');
    if (require('node:fs').existsSync(indexPath)) {
      return res.sendFile(indexPath);
    }
    res.json({ message: 'FoodLink AI Backend API running. Public assets will be served here.' });
  });

  // Global error handler
  app.use((err, req, res, next) => {
    console.error('Unhandled server error:', err);
    res.status(500).json({
      success: false,
      message: 'An internal server error occurred',
      error: process.env.NODE_ENV === 'development' ? err.message : undefined
    });
  });

  return app;
}

module.exports = { createApp };
