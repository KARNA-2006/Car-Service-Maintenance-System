const express = require('express');
const settingsController = require('../controllers/settingsController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', settingsController.getSystemStatusAndSettings);
router.put('/', authorizeRoles('admin'), settingsController.updateGarageSettings);

module.exports = router;
