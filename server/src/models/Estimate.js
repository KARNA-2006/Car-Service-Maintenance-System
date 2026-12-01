const mongoose = require('mongoose');

const estimateSchema = new mongoose.Schema(
  {
    estimateNumber: {
      type: String,
      required: true,
      unique: true,
    },
    jobCard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobCard',
      required: true,
      index: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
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
    },
    version: {
      type: Number,
      default: 1,
      min: 1,
    },
    isAdditionalWork: {
      type: Boolean,
      default: false,
    },
    items: [
      {
        product: {
          type: mongoose.Schema.Types.ObjectId,
          ref: 'Product',
          default: null,
        },
        sku: { type: String, trim: true, default: '' },
        warrantyMonths: { type: Number, default: 0, min: 0 },
        title: { type: String, required: true, trim: true },
        itemType: {
          type: String,
          enum: ['service', 'part', 'labor'],
          default: 'service',
        },
        quantity: { type: Number, required: true, min: 1, default: 1 },
        partsCost: { type: Number, default: 0, min: 0 },
        laborCost: { type: Number, default: 0, min: 0 },
        lineTotal: { type: Number, required: true, min: 0 },
        approved: { type: Boolean, default: true },
      },
    ],
    subtotal: { type: Number, required: true, min: 0 },
    discountAmount: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 18, min: 0 },
    taxAmount: { type: Number, required: true, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    status: {
      type: String,
      enum: ['Draft', 'Pending Approval', 'Approved', 'Rejected', 'Superseded'],
      default: 'Pending Approval',
      index: true,
    },
    rejectionAction: {
      type: String,
      enum: ['re_estimate', 'cancel_booking', null],
      default: null,
    },
    notes: { type: String, trim: true, default: '' },
    customerDecisionNote: { type: String, trim: true, default: '' },
    decidedAt: { type: Date, default: null },
    createdBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Estimate', estimateSchema);