const User = require('../models/User');
const jwt = require('jsonwebtoken');

// Login user
const login = async (req, res, next) => {
  try {
    const email = req.body.email.trim().toLowerCase();
    const { password } = req.body;

    // Check if user exists (select: false means we need to explicitly include password)
    const user = await User.findOne({ email }).select('+password');

    if (!user) {
      return res.status(401).json({
        error: 'Invalid credentials',
      });
    }

    // Compare password
    const isPasswordValid = await user.comparePassword(password);

    if (!isPasswordValid) {
      return res.status(401).json({
        error: 'Invalid credentials',
      });
    }

    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret || !jwtSecret.trim()) {
      throw new Error('JWT_SECRET is not configured');
    }

    // Generate JWT token with explicit HS256 algorithm
    const token = jwt.sign(
      { userId: user._id, role: user.role },
      jwtSecret,
      {
        algorithm: 'HS256',
        expiresIn: process.env.JWT_EXPIRES_IN || '1d',
      }
    );

    // Return safe user object without password
    const safeUser = user.getSafeProfile();

    res.json({
      token,
      user: safeUser,
    });
  } catch (error) {
    next(error);
  }
};

// Return authenticated user profile
const getMe = (req, res) => {
  if (!req.user) {
    return res.status(401).json({ error: 'Unauthorized' });
  }
  res.json(req.user);
};

module.exports = { login, getMe };
