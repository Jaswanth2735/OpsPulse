const express = require('express');
const { rateLimit } = require('express-rate-limit');
const router = express.Router();

const { validate, loginSchema } = require('../middleware/validation');
const { login: loginCtrl, getMe } = require('../controllers/authController');
const { authenticate } = require('../middleware/authMiddleware');

// Stricter rate limiter for login attempts: 10 requests per 15-minute window per IP
const loginLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: true,
  legacyHeaders: false,
  message: {
    error: 'Too many login attempts. Please try again later.',
  },
});

router.post('/login', loginLimiter, validate(loginSchema), loginCtrl);

// Protected endpoint: returns authenticated user profile
router.get('/me', authenticate, getMe);

module.exports = router;