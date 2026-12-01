const mongoose = require('mongoose');

const serviceSchema = new mongoose.Schema(
  {
    name: {
      type: String,
      required: [true, 'Service name is required'],
      trim: true,
      unique: true,
    },
    category: {
      type: String,
      required: [true, 'Service category is required'],
      enum: [
        'Periodic Maintenance',
        'Engine & Transmission',
        'Brakes & Suspension',
        'AC & Electrical',
        'Tires & Alignment',
        'Detailing & Body',
        'Diagnostics',
      ],
    },
    description: {
      type: String,
      required: [true, 'Service description is required'],
      trim: true,
    },
    estimatedDurationMinutes: {
      type: Number,
      required: true,
      min: 15,
      default: 60,
    },
    price: {
      type: Number,
      required: true,
      min: 0,
    },
    isActive: {
      type: Boolean,
      default: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Service', serviceSchema);
