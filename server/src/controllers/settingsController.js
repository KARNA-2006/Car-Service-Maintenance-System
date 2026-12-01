const GarageSetting = require('../models/GarageSetting');
const config = require('../config/env');

async function getSystemStatusAndSettings(req, res, next) {
  try {
    const settings = await GarageSetting.getSettings();
    return res.json({
      settings,
      integrations: {
        smtpConfigured: config.isSmtpConfigured(),
        razorpayConfigured: config.isRazorpayConfigured(),
        allowedEmailCategories: ['OTP', 'Invoice', 'Promotional Offers', 'Maintenance Reminders'],
      },
    });
  } catch (error) {
    next(error);
  }
}

async function updateGarageSettings(req, res, next) {
  try {
    const settings = await GarageSetting.getSettings();
    const fields = [
      'garageName',
      'address',
      'phone',
      'email',
      'gstin',
      'taxRate',
      'pointsPerHundred',
      'pointValueInRupees',
      'maxRedeemPercentage',
      'defaultServiceIntervalDays',
      'defaultServiceIntervalKm',
      'timeSlots',
      'maxBookingsPerSlot',
    ];

    fields.forEach((field) => {
      if (req.body[field] !== undefined) {
        settings[field] = req.body[field];
      }
    });

    await settings.save();
    return res.json({ message: 'Garage settings updated', settings });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  getSystemStatusAndSettings,
  updateGarageSettings,
};
