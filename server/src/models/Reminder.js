const mongoose = require('mongoose');

const reminderSchema = new mongoose.Schema(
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
    reminderType: {
      type: String,
      enum: ['date', 'odometer', 'combined'],
      required: true,
    },
    dueDate: {
      type: Date,
      default: null,
    },
    dueOdometer: {
      type: Number,
      default: null,
    },
    periodKey: {
      type: String,
      required: true,
    },
    status: {
      type: String,
      enum: ['Pending', 'Sent', 'Dismissed', 'Completed'],
      default: 'Pending',
    },
    emailSent: {
      type: Boolean,
      default: false,
    },
    emailSentAt: {
      type: Date,
      default: null,
    },
    message: {
      type: String,
      required: true,
      trim: true,
    },
  },
  { timestamps: true }
);

reminderSchema.index({ vehicle: 1, periodKey: 1 }, { unique: true });

module.exports = mongoose.model('Reminder', reminderSchema);
