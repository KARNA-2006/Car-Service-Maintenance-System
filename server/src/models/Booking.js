const mongoose = require('mongoose');

const WORKFLOW_STATUSES = [
  'Booked',
  'Confirmed',
  'Checked In',
  'Inspection',
  'Awaiting Customer Approval',
  'In Progress',
  'Quality Check',
  'Completed',
  'Delivered',
  'Cancelled',
];

const bookingSchema = new mongoose.Schema(
  {
    bookingNumber: {
      type: String,
      required: true,
      unique: true,
    },
    customer: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
      index: true,
    },
    vehicle: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Vehicle',
      required: true,
      index: true,
    },
    services: [
      {
        service: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Service',
          required: true,
        },
        name: { type: String, required: true },
        price: { type: Number, required: true, min: 0 },
        estimatedDurationMinutes: { type: Number, default: 60 },
      },
    ],
    preferredDate: {
      type: Date,
      required: true,
      index: true,
    },
    timeSlot: {
      type: String,
      required: true,
      trim: true,
    },
    concernDescription: {
      type: String,
      trim: true,
      default: '',
    },
    status: {
      type: String,
      enum: WORKFLOW_STATUSES,
      default: 'Booked',
      index: true,
    },
    assignedMechanic: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    checkedInAt: { type: Date, default: null },
    completedAt: { type: Date, default: null },
    deliveredAt: { type: Date, default: null },
    cancellationReason: { type: String, trim: true, default: '' },
    rescheduleNotes: { type: String, trim: true, default: '' },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Booking', bookingSchema);
module.exports.WORKFLOW_STATUSES = WORKFLOW_STATUSES;
