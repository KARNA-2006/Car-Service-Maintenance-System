const mongoose = require('mongoose');
const { WORKFLOW_STATUSES } = require('./Booking');

const jobCardSchema = new mongoose.Schema(
  {
    jobNumber: {
      type: String,
      required: true,
      unique: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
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
    odometerReading: {
      type: Number,
      required: true,
      min: 0,
    },
    requestedServices: [
      {
        service: { type: mongoose.Schema.Types.ObjectId, ref: 'Service' },
        name: String,
        price: Number,
      },
    ],
    assignedMechanic: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      default: null,
      index: true,
    },
    status: {
      type: String,
      enum: WORKFLOW_STATUSES,
      default: 'Checked In',
      index: true,
    },
    repairNotes: {
      type: String,
      trim: true,
      default: '',
    },
    partsUsed: [
      {
        name: { type: String, required: true, trim: true },
        partNumber: { type: String, trim: true, default: '' },
        quantity: { type: Number, required: true, min: 1, default: 1 },
        unitCost: { type: Number, required: true, min: 0 },
        totalCost: { type: Number, required: true, min: 0 },
        warrantyMonths: { type: Number, default: 6, min: 0 },
        isAuthorized: { type: Boolean, default: false },
      },
    ],
    laborItems: [
      {
        description: { type: String, required: true, trim: true },
        hours: { type: Number, required: true, min: 0.25, default: 1 },
        cost: { type: Number, required: true, min: 0 },
        isAuthorized: { type: Boolean, default: false },
      },
    ],
    qualityCheck: {
      completed: { type: Boolean, default: false },
      checkedBy: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
      checkedAt: { type: Date, default: null },
      checklist: [
        {
          item: { type: String, required: true },
          passed: { type: Boolean, default: false },
          note: { type: String, default: '' },
        },
      ],
      notes: { type: String, default: '' },
    },
    workflowTimestamps: {
      checkedInAt: { type: Date, default: Date.now },
      inspectionStartedAt: { type: Date, default: null },
      inspectionCompletedAt: { type: Date, default: null },
      approvalRequestedAt: { type: Date, default: null },
      approvedAt: { type: Date, default: null },
      workStartedAt: { type: Date, default: null },
      qualityCheckAt: { type: Date, default: null },
      completedAt: { type: Date, default: null },
      deliveredAt: { type: Date, default: null },
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('JobCard', jobCardSchema);
