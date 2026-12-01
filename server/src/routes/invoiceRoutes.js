const express = require('express');
const invoiceController = require('../controllers/invoiceController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorizeRoles('admin', 'customer', 'support'), invoiceController.listInvoices);
router.get('/:id', authorizeRoles('admin', 'customer', 'support'), invoiceController.getInvoiceById);
router.get('/:id/pdf', authorizeRoles('admin', 'customer'), invoiceController.downloadInvoicePdf);
router.post('/', authorizeRoles('admin'), invoiceController.generateInvoice);
router.post('/:id/resend-email', authorizeRoles('admin'), invoiceController.resendInvoiceEmail);

module.exports = router;
