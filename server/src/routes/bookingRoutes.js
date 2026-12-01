const express = require('express');
const bookingController = require('../controllers/bookingController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/slots', bookingController.getAvailableSlots);
router.get('/', bookingController.listBookings);
router.post('/', authorizeRoles('customer', 'admin'), bookingController.createBooking);
router.patch('/:id/confirm', authorizeRoles('admin'), bookingController.confirmBooking);
router.patch('/:id/reschedule', authorizeRoles('customer', 'admin'), bookingController.rescheduleBooking);
router.patch('/:id/cancel', authorizeRoles('customer', 'admin'), bookingController.cancelBooking);
router.post('/:id/check-in', authorizeRoles('admin'), bookingController.checkInBooking);

module.exports = router;
