const express = require('express');
const helmet = require('helmet');
const cors = require('cors');
const { rateLimit } = require('express-rate-limit');

const healthRoutes = require('./routes/healthRoutes');
const authRoutes = require('./routes/authRoutes');
const serviceRoutes = require('./routes/serviceRoutes');
const incidentRoutes = require('./routes/incidentRoutes');
const remediationRoutes = require('./routes/remediationRoutes');
const auditLogRoutes = require('./routes/auditLogRoutes');
const userRoutes = require('./routes/userRoutes');

const app = express();

// Security middleware
app.use(helmet());
app.use(cors({ origin: process.env.CLIENT_URL || false }));
app.use(express.json({ limit: '100kb' }));

const createApiLimiter = (overrides = {}) =>
  rateLimit({
    windowMs: 15 * 60 * 1000,
    limit: 100,
    standardHeaders: true,
    legacyHeaders: false,
    message: {
      error: 'Too many requests, please try again later.',
    },
    ...overrides,
  });

// Health endpoint is excluded from global rate limiting so liveness polling never exhausts API quota
app.use('/api/v1', healthRoutes);

// Rate limiting: 100 requests per 15-minute window per IP for all remaining API routes
const limiter = createApiLimiter();
app.use(limiter);

// API routes
app.use('/api/v1/auth', authRoutes);
app.use('/api/v1/services', serviceRoutes);
app.use('/api/v1/incidents', incidentRoutes);
app.use('/api/v1/remediations', remediationRoutes);
app.use('/api/v1/audit-logs', auditLogRoutes);
app.use('/api/v1/users', userRoutes);

// Centralized 404 handler
app.use((req, res) => {
  res.status(404).json({
    error: 'Not found',
    message: `Route ${req.originalUrl} not found`,
  });
});

// Centralized error handler
app.use((err, req, res, next) => {
  // Log error without exposing secrets
  console.error('Error:', err.message);

  const statusCode = err.statusCode || err.status || 500;
  const isDevelopment = process.env.NODE_ENV === 'development';

  // Never expose internal 5xx error details outside development
  const response = {
    error:
      statusCode >= 500 && !isDevelopment
        ? 'Internal Server Error'
        : err.message || 'Internal Server Error',
  };

  if (statusCode >= 500 && isDevelopment) {
    response.stack = err.stack;
  }

  res.status(statusCode).json(response);
});

module.exports = app;
module.exports.createApiLimiter = createApiLimiter;
