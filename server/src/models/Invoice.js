const mongoose = require('mongoose');

const invoiceSchema = new mongoose.Schema(
  {
    invoiceNumber: {
      type: String,
      required: true,
      unique: true,
    },
    booking: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Booking',
      required: true,
    },
    jobCard: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'JobCard',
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
    estimate: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'Estimate',
      default: null,
    },
    items: [
      {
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
      },
    ],
    subtotal: { type: Number, required: true, min: 0 },
    couponCode: { type: String, trim: true, uppercase: true, default: '' },
    couponDiscount: { type: Number, default: 0, min: 0 },
    pointsRedeemed: { type: Number, default: 0, min: 0 },
    pointsDiscount: { type: Number, default: 0, min: 0 },
    discountTotal: { type: Number, default: 0, min: 0 },
    taxRate: { type: Number, default: 18, min: 0 },
    taxAmount: { type: Number, required: true, min: 0 },
    grandTotal: { type: Number, required: true, min: 0 },
    amountPaid: { type: Number, default: 0, min: 0 },
    balanceDue: { type: Number, required: true, min: 0 },
    paymentStatus: {
      type: String,
      enum: ['Pending', 'Partially Paid', 'Paid', 'Refunded'],
      default: 'Pending',
      index: true,
    },
    issueDate: { type: Date, default: Date.now },
    issuedBy: {
      type: mongoose.Schema.Types.ObjectId,
      ref: 'User',
      required: true,
    },
    lastEmailSentAt: { type: Date, default: null },
    emailSendCount: { type: Number, default: 0 },
    loyaltyPointsAwarded: { type: Number, default: 0 },
  },
  { timestamps: true }
);

module.exports = mongoose.model('Invoice', invoiceSchema);
