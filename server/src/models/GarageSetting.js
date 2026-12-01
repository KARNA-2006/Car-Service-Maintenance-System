const mongoose = require('mongoose');

const garageSettingSchema = new mongoose.Schema(
  {
    key: {
      type: String,
      default: 'default',
      unique: true,
    },
    garageName: {
      type: String,
      default: 'ApexAuto Service Centre',
      trim: true,
    },
    address: {
      type: String,
      default: '42 Industrial Estate, Sector 18, Gurugram, HR 122015',
      trim: true,
    },
    phone: {
      type: String,
      default: '+91 98110 45678',
      trim: true,
    },
    email: {
      type: String,
      default: 'care@apexauto.local',
      trim: true,
    },
    gstin: {
      type: String,
      default: '06AABCA1234F1Z5',
      trim: true,
    },
    taxRate: {
      type: Number,
      default: 18,
      min: 0,
      max: 50,
    },
    pointsPerHundred: {
      type: Number,
      default: 2,
      min: 0,
    },
    pointValueInRupees: {
      type: Number,
      default: 1,
      min: 0.1,
    },
    maxRedeemPercentage: {
      type: Number,
      default: 30,
      min: 0,
      max: 100,
    },
    defaultServiceIntervalDays: {
      type: Number,
      default: 180,
      min: 30,
    },
    defaultServiceIntervalKm: {
      type: Number,
      default: 10000,
      min: 1000,
    },
    timeSlots: {
      type: [String],
      default: ['09:00 AM', '11:00 AM', '02:00 PM', '04:00 PM'],
    },
    maxBookingsPerSlot: {
      type: Number,
      default: 3,
      min: 1,
    },
  },
  { timestamps: true }
);

garageSettingSchema.statics.getSettings = async function getSettings() {
  let settings = await this.findOne({ key: 'default' });
  if (!settings) {
    settings = await this.create({ key: 'default' });
  }
  return settings;
};

module.exports = mongoose.model('GarageSetting', garageSettingSchema);
