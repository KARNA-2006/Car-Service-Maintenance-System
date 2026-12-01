const mongoose = require('mongoose');

const vehicleSchema = new mongoose.Schema(
  {
    owner: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    registrationNumber: {
      type: String,
      required: [true, 'Registration number is required'],
      unique: true,
      uppercase: true,
      trim: true,
    },
    make: {
      type: String,
      required: [true, 'Vehicle make is required'],
      trim: true,
    },
    model: {
      type: String,
      required: [true, 'Vehicle model is required'],
      trim: true,
    },
    variant: {
      type: String,
      trim: true,
      default: '',
    },
    year: {
      type: Number,
      required: [true, 'Manufacturing year is required'],
      min: 1980,
      max: 2035,
    },
    fuelType: {
      type: String,
      enum: ['Petrol', 'Diesel', 'CNG', 'Electric', 'Hybrid'],
      required: true,
    },
    odometerReading: {
      type: Number,
      required: true,
      min: 0,
      default: 0,
    },
    vin: {
      type: String,
      trim: true,
      uppercase: true,
      default: '',
    },
    color: {
      type: String,
      trim: true,
      default: '',
    },
    lastServiceDate: {
      type: Date,
      default: null,
    },
    lastServiceOdometer: {
      type: Number,
      default: null,
    },
    nextServiceIntervalDays: {
      type: Number,
      default: 180,
      min: 30,
    },
    nextServiceIntervalKm: {
      type: Number,
      default: 10000,
      min: 1000,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Vehicle', vehicleSchema);
