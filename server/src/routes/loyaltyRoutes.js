const express = require('express');
const loyaltyController = require('../controllers/loyaltyController');
const { authenticate, authorizeRoles } = require('../middleware/auth');

const router = express.Router();

router.use(authenticate);

router.get('/summary', authorizeRoles('customer', 'admin'), loyaltyController.getLoyaltySummary);
router.get('/offers', loyaltyController.listOffers);
router.post('/offers', authorizeRoles('admin'), loyaltyController.createOffer);
router.put('/offers/:id', authorizeRoles('admin'), loyaltyController.updateOffer);
router.delete('/offers/:id', authorizeRoles('admin'), loyaltyController.deleteOffer);
router.post('/offers/validate', loyaltyController.validateCouponEndpoint);
router.post('/offers/:id/campaign', authorizeRoles('admin'), loyaltyController.sendOfferCampaign);

module.exports = router;
