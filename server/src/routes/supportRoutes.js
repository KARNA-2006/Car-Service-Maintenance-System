const express = require('express');
const supportController = require('../controllers/supportController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/tickets', authorizeRoles('customer', 'support', 'admin'), supportController.listTickets);
router.post('/tickets', authorizeRoles('customer'), supportController.createTicket);
router.get('/tickets/:id', authorizeRoles('customer', 'support', 'admin'), supportController.getTicketDetails);
router.patch('/tickets/:id', authorizeRoles('support', 'admin'), supportController.updateTicket);
router.post(
  '/tickets/:id/messages',
  authorizeRoles('customer', 'support', 'admin'),
  supportController.postTicketMessage
);

module.exports = router;
