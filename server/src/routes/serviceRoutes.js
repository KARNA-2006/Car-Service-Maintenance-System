const express = require('express');
const jwt = require('jsonwebtoken');
const config = require('../config/env');
const User = require('../models/User');
const serviceController = require('../controllers/serviceController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

async function optionalAuth(req, res, next) {
  try {
    const authHeader = req.headers.authorization;
    if (authHeader && authHeader.startsWith('Bearer ')) {
      const decoded = jwt.verify(authHeader.split(' ')[1], config.jwtSecret);
      req.user = await User.findById(decoded.id);
    }
  } catch (err) {
    // Ignore invalid optional token for public catalog read
  }
  next();
}

router.get('/', optionalAuth, serviceController.listServices);
router.post('/', authenticate, authorizeRoles('admin'), serviceController.createService);
router.put('/:id', authenticate, authorizeRoles('admin'), serviceController.updateService);
router.delete('/:id', authenticate, authorizeRoles('admin'), serviceController.deleteService);

module.exports = router;
