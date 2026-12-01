const Offer = require('../models/Offer');
const RewardTransaction = require('../models/RewardTransaction');
const User = require('../models/User');
const GarageSetting = require('../models/GarageSetting');
const { validateAndComputeCoupon } = require('./invoiceController');
const { sendPromotionalEmail } = require('../services/emailService');

async function getLoyaltySummary(req, res, next) {
  try {
    const targetCustomerId =
      req.user.role === 'admin' && req.query.customerId ? req.query.customerId : req.user._id;

    const [customer, transactions, settings] = await Promise.all([
      User.findById(targetCustomerId).select('name email loyaltyPoints marketingOptOut'),
      RewardTransaction.find({ customer: targetCustomerId })
        .populate('invoice', 'invoiceNumber grandTotal')
        .sort({ createdAt: -1 }),
      GarageSetting.getSettings(),
    ]);

    if (!customer) return res.status(404).json({ message: 'Customer not found' });

    return res.json({
      pointsBalance: customer.loyaltyPoints,
      pointValueInRupees: settings.pointValueInRupees,
      pointsPerHundred: settings.pointsPerHundred,
      maxRedeemPercentage: settings.maxRedeemPercentage,
      transactions,
    });
  } catch (error) {
    next(error);
  }
}

async function listOffers(req, res, next) {
  try {
    const now = new Date();
    const filter = {};
    if (req.user.role !== 'admin') {
      filter.isActive = true;
      filter.startDate = { $lte: now };
      filter.expiryDate = { $gte: now };
      filter.$or = [{ eligibleCustomers: { $size: 0 } }, { eligibleCustomers: req.user._id }];
    }

    const offers = await Offer.find(filter)
      .populate('eligibleServices', 'name category')
      .populate('eligibleCustomers', 'name email marketingOptOut')
      .sort({ createdAt: -1 });

    return res.json({ offers });
  } catch (error) {
    next(error);
  }
}

async function createOffer(req, res, next) {
  try {
    const {
      name,
      description,
      code,
      discountType,
      discountValue,
      minOrderAmount,
      maxDiscountAmount,
      startDate,
      expiryDate,
      eligibleServices,
      eligibleCustomers,
      isActive,
    } = req.body;

    if (!name || !description || !code || !discountType || !discountValue || !startDate || !expiryDate) {
      return res.status(400).json({ message: 'All core offer fields and dates are required' });
    }

    const offer = await Offer.create({
      name: String(name).trim(),
      description: String(description).trim(),
      code: String(code).trim().toUpperCase(),
      discountType,
      discountValue: Number(discountValue),
      minOrderAmount: Number(minOrderAmount) || 0,
      maxDiscountAmount: maxDiscountAmount ? Number(maxDiscountAmount) : null,
      startDate: new Date(startDate),
      expiryDate: new Date(expiryDate),
      eligibleServices: Array.isArray(eligibleServices) ? eligibleServices : [],
      eligibleCustomers: Array.isArray(eligibleCustomers) ? eligibleCustomers : [],
      isActive: isActive !== undefined ? Boolean(isActive) : true,
    });

    return res.status(201).json({ message: 'Offer created', offer });
  } catch (error) {
    next(error);
  }
}

async function updateOffer(req, res, next) {
  try {
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ message: 'Offer not found' });

    const fields = [
      'name',
      'description',
      'discountType',
      'discountValue',
      'minOrderAmount',
      'maxDiscountAmount',
      'startDate',
      'expiryDate',
      'eligibleServices',
      'eligibleCustomers',
      'isActive',
    ];
    fields.forEach((f) => {
      if (req.body[f] !== undefined) offer[f] = req.body[f];
    });

    await offer.save();
    return res.json({ message: 'Offer updated', offer });
  } catch (error) {
    next(error);
  }
}

async function deleteOffer(req, res, next) {
  try {
    const offer = await Offer.findByIdAndDelete(req.params.id);
    if (!offer) return res.status(404).json({ message: 'Offer not found' });
    return res.json({ message: 'Offer deleted' });
  } catch (error) {
    next(error);
  }
}

async function validateCouponEndpoint(req, res, next) {
  try {
    const { code, subtotal, serviceIds = [] } = req.body;
    const customerId = req.body.customerId || req.user._id;
    const result = await validateAndComputeCoupon(code, Number(subtotal) || 0, customerId, serviceIds);
    return res.json({
      valid: true,
      discount: result.discount,
      offer: result.offer,
    });
  } catch (error) {
    next(error);
  }
}

async function sendOfferCampaign(req, res, next) {
  try {
    const offer = await Offer.findById(req.params.id);
    if (!offer) return res.status(404).json({ message: 'Offer not found' });
    if (!offer.isActive) {
      return res.status(400).json({ message: 'Cannot send promotional campaign for an inactive offer' });
    }

    const { customerIds } = req.body;
    const customerFilter = { role: 'customer', isActive: true };
    if (Array.isArray(customerIds) && customerIds.length > 0) {
      customerFilter._id = { $in: customerIds };
    } else if (offer.eligibleCustomers && offer.eligibleCustomers.length > 0) {
      customerFilter._id = { $in: offer.eligibleCustomers };
    }

    const recipients = await User.find(customerFilter).select('name email marketingOptOut');
    const stats = {
      targeted: recipients.length,
      sent: 0,
      skippedOptOut: 0,
      failed: 0,
    };

    for (const customer of recipients) {
      if (customer.marketingOptOut) {
        stats.skippedOptOut += 1;
        continue;
      }

      const emailRes = await sendPromotionalEmail({
        to: customer.email,
        customerName: customer.name,
        offer,
      });

      if (emailRes.sent) {
        stats.sent += 1;
      } else {
        stats.failed += 1;
      }
    }

    offer.lastCampaignSentAt = new Date();
    offer.lastCampaignStats = stats;
    await offer.save();

    return res.json({
      message: 'Promotional campaign processed',
      stats,
      offer,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getLoyaltySummary,
  listOffers,
  createOffer,
  updateOffer,
  deleteOffer,
  validateCouponEndpoint,
  sendOfferCampaign,
};
