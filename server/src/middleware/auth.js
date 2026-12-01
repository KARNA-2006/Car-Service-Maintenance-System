const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');

const VALID_ROLES = ['admin', 'mechanic', 'customer', 'support'];

async function protect(req, res, next) {
  try {
    const authHeader = req.headers.authorization || '';
    const token = authHeader.startsWith('Bearer ') ? authHeader.slice(7).trim() : null;

    if (!token) {
      return res.status(401).json({ message: 'Not authorized, token missing' });
    }

    const decoded = jwt.verify(token, config.jwtAccessSecret);
    const user = await User.findById(decoded.id);

    if (!user || !user.isActive) {
      return res.status(401).json({ message: 'Account inactive or not found' });
    }

    if (!VALID_ROLES.includes(user.role)) {
      return res.status(403).json({ message: 'Forbidden: invalid user role' });
    }

    if ((user.tokenVersion || 0) !== decoded.tokenVersion) {
      return res.status(401).json({ message: 'Session revoked. Please sign in again.' });
    }

    if (!user.isVerified) {
      return res.status(403).json({
        message: 'Please verify your email address before accessing this resource.',
        requiresVerification: true,
      });
    }

    req.user = user;
    next();
  } catch (error) {
    if (error.name === 'TokenExpiredError') {
      return res.status(401).json({
        message: 'Access token expired',
        code: 'TOKEN_EXPIRED',
      });
    }
    return res.status(401).json({ message: 'Not authorized, invalid token' });
  }
}

function authorizeRoles(...roles) {
  const allowed = roles.flat();
  return (req, res, next) => {
    if (!req.user || !allowed.includes(req.user.role)) {
      return res.status(403).json({ message: 'Forbidden: insufficient permissions' });
    }
    next();
  };
}

module.exports = {
  protect,
  authenticate: protect,
  authorizeRoles,
  authorize: authorizeRoles,
  VALID_ROLES,
};