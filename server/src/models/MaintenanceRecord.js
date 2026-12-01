const mongoose = require('mongoose');

const maintenanceRecordSchema = new mongoose.Schema(
  {
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      default: null,
    },
    jobCard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobCard',
      default: null,
    },
    invoice: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Invoice',
      default: null,
    },
    serviceDate: {
      type: Date,
      required: true,
      default: Date.now,
    },
    odometerReading: {
      type: Number,
      required: true,
      min: 0,
    },
    serviceType: {
      type: String,
      required: true,
      trim: true,
    },
    servicesPerformed: [{ type: String, trim: true }],
    partsReplaced: [
      {
        name: { type: String, required: true, trim: true },
        quantity: { type: Number, default: 1 },
        warrantyMonths: { type: Number, default: 6 },
        cost: { type: Number, default: 0 },
      },
    ],
    repairNotes: {
      type: String,
      trim: true,
      default: '',
    },
    totalCost: {
      type: Number,
      default: 0,
      min: 0,
    },
    garageName: {
      type: String,
      default: 'ApexAuto Service Centre',
    },
    recordedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('MaintenanceRecord', maintenanceRecordSchema);
