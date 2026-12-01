const express = require('express');
const feedbackController = require('../controllers/feedbackController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorizeRoles('admin', 'customer', 'support'), feedbackController.listFeedback);
router.post('/', authorizeRoles('customer'), feedbackController.submitFeedback);

module.exports = router;
