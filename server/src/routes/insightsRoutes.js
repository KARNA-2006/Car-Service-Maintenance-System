const express = require('express');
const insightsController = require('../controllers/insightsController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/admin', authorizeRoles('admin'), insightsController.getAdminInsights);
router.get('/customer', authorizeRoles('customer'), insightsController.getCustomerInsights);
router.get('/reminders', authorizeRoles('customer', 'admin'), insightsController.listReminders);
router.post('/reminders/trigger', authorizeRoles('admin'), insightsController.triggerRemindersManual);
router.patch('/reminders/:id/dismiss', authorizeRoles('customer', 'admin'), insightsController.dismissReminder);

module.exports = router;
