const jwt = require('jsonwebtoken');
const mongoose = require('mongoose');
const User = require('../models/User');

const authenticate = async (req, res, next) => {
  try {
    // Extract token from Authorization header: "Bearer <token>"
    const authHeader = req.headers.authorization;

    if (!authHeader || typeof authHeader !== 'string') {
      return res.status(401).json({
        error: 'Unauthorized - No token provided',
      });
    }

    const parts = authHeader.trim().split(/\s+/);
    if (parts.length !== 2 || parts[0].toLowerCase() !== 'bearer' || !parts[1]) {
      return res.status(401).json({
        error: 'Unauthorized - Invalid token format',
      });
    }

    const token = parts[1];
    const jwtSecret = process.env.JWT_SECRET;
    if (!jwtSecret || !jwtSecret.trim()) {
      throw new Error('JWT_SECRET is not configured');
    }

    // Verify JWT signature and expiration with pinned HS256 algorithm
    const decoded = jwt.verify(token, jwtSecret, { algorithms: ['HS256'] });

    if (!decoded || !decoded.userId || !mongoose.Types.ObjectId.isValid(decoded.userId)) {
      return res.status(401).json({
        error: 'Unauthorized - Invalid or expired token',
      });
    }

    // Load user from MongoDB without password hash - never trust role from JWT payload alone
    const user = await User.findById(decoded.userId);

    if (!user) {
      return res.status(401).json({
        error: 'Unauthorized - User not found',
      });
    }

    // Attach safe user object to request
    req.user = user.getSafeProfile();
    req.userId = user._id;
    req.userRole = user.role;

    next();
  } catch (error) {
    if (
      error.name === 'JsonWebTokenError' ||
      error.name === 'TokenExpiredError' ||
      error.name === 'NotBeforeError' ||
      error.name === 'CastError'
    ) {
      return res.status(401).json({
        error: 'Unauthorized - Invalid or expired token',
      });
    }
    next(error);
  }
};

const authorize = (...allowedRoles) => (req, res, next) => {
  // req.userRole is populated from the database by authenticate middleware
  const userRole = req.userRole;

  if (!userRole) {
    return res.status(401).json({
      error: 'Unauthorized - No user role available',
    });
  }

  if (!allowedRoles.includes(userRole)) {
    return res.status(403).json({
      error: 'Forbidden - Insufficient permissions',
    });
  }

  next();
};

module.exports = { authenticate, authorize };
