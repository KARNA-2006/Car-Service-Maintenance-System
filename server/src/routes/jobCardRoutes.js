const express = require('express');
const jobCardController = require('../controllers/jobCardController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/', authorizeRoles('admin', 'mechanic', 'customer', 'support'), jobCardController.listJobCards);
router.get('/:id', authorizeRoles('admin', 'mechanic', 'customer', 'support'), jobCardController.getJobCardById);
router.patch('/:id/assign-mechanic', authorizeRoles('admin'), jobCardController.assignMechanic);
router.patch('/:id/work', authorizeRoles('admin', 'mechanic'), jobCardController.updateJobWork);
router.post('/:id/quality-check', authorizeRoles('admin'), jobCardController.completeQualityCheck);
router.patch('/:id/status', authorizeRoles('admin', 'mechanic'), jobCardController.transitionJobStatus);

module.exports = router;