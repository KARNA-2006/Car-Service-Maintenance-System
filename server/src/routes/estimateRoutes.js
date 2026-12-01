const express = require('express');
const estimateController = require('../controllers/estimateController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorizeRoles('admin', 'mechanic', 'customer'), estimateController.listEstimates);
router.post('/', authorizeRoles('admin', 'mechanic'), estimateController.createEstimate);
router.patch('/:id/decide', authorizeRoles('customer', 'admin'), estimateController.decideEstimate);

module.exports = router;
