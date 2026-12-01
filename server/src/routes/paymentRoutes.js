const express = require('express');
const paymentController = require('../controllers/paymentController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorizeRoles('admin', 'customer'), paymentController.listPayments);
router.post('/manual', authorizeRoles('admin'), paymentController.recordManualPayment);
router.post('/razorpay/order', authorizeRoles('customer', 'admin'), paymentController.createRazorpayOrderEndpoint);
router.post('/razorpay/verify', authorizeRoles('customer', 'admin'), paymentController.verifyRazorpayPayment);
router.post('/razorpay/failed', authorizeRoles('customer', 'admin'), paymentController.recordRazorpayFailure);

module.exports = router;
