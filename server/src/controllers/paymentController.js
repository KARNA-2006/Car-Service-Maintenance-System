const Payment = require('../models/Payment');
const Invoice = require('../models/Invoice');
const User = require('../models/User');
const RewardTransaction = require('../models/RewardTransaction');
const GarageSetting = require('../models/GarageSetting');
const config = require('../config/env');
const { roundCurrency } = require('../utils/codeGenerator');
const { createRazorpayOrder, verifyRazorpaySignature } = require('../services/razorpayService');

async function applySuccessfulPayment(invoice, paymentAmount, actorId) {
  invoice.amountPaid = roundCurrency(invoice.amountPaid + paymentAmount);
  invoice.balanceDue = roundCurrency(Math.max(0, invoice.grandTotal - invoice.amountPaid));

  if (invoice.balanceDue <= 0) {
    invoice.balanceDue = 0;
    invoice.paymentStatus = 'Paid';
  } else {
    invoice.paymentStatus = 'Partially Paid';
  }

  // Award loyalty points once when invoice becomes fully Paid
  if (invoice.paymentStatus === 'Paid' && invoice.loyaltyPointsAwarded === 0) {
    const settings = await GarageSetting.getSettings();
    const pointsPerHundred = settings.pointsPerHundred || 0;
    const earnedPoints = Math.floor((invoice.grandTotal / 100) * pointsPerHundred);

    if (earnedPoints > 0) {
      const customer = await User.findById(invoice.customer);
      if (customer) {
        customer.loyaltyPoints += earnedPoints;
        await customer.save();

        invoice.loyaltyPointsAwarded = earnedPoints;
        await RewardTransaction.create({
          customer: customer._id,
          invoice: invoice._id,
          type: 'earned',
          points: earnedPoints,
          balanceAfter: customer.loyaltyPoints,
          description: `Earned from paid Invoice ${invoice.invoiceNumber}`,
          createdBy: actorId || null,
        });
      }
    }
  }

  await invoice.save();
  return invoice;
}

async function listPayments(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    }
    if (req.query.invoiceId) {
      filter.invoice = req.query.invoiceId;
    }

    const rawPayments = await Payment.find(filter)
      .populate({
        path: 'invoice',
        select: 'invoiceNumber grandTotal paymentStatus balanceDue vehicle jobCard',
        populate: [
          { path: 'vehicle', select: '_id' },
          { path: 'jobCard', select: '_id' },
        ],
      })
      .populate('customer', 'name email')
      .populate('recordedBy', 'name role')
      .sort({ createdAt: -1 });

    // Exclude orphaned payments whose invoice, vehicle, or jobCard no longer exists
    const payments = rawPayments.filter(
      (p) => p.invoice && p.invoice.vehicle && p.invoice.jobCard
    );

    return res.json({ payments });
  } catch (error) {
    next(error);
  }
}

async function recordManualPayment(req, res, next) {
  try {
    const { invoiceId, amount, method, upiReference, notes } = req.body;
    if (!invoiceId || !amount || !['Cash', 'UPI'].includes(method)) {
      return res.status(400).json({ message: 'Invoice ID, valid amount, and method (Cash or UPI) are required' });
    }

    const invoice = await Invoice.findById(invoiceId)
      .populate('vehicle', '_id')
      .populate('jobCard', '_id');
    if (!invoice || !invoice.vehicle || !invoice.jobCard) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    if (invoice.paymentStatus === 'Paid' || invoice.balanceDue <= 0) {
      return res.status(400).json({ message: 'Invoice is already fully paid' });
    }

    const payAmount = roundCurrency(Number(amount));
    if (Number.isNaN(payAmount) || payAmount <= 0) {
      return res.status(400).json({ message: 'Payment amount must be greater than zero' });
    }
    if (payAmount > invoice.balanceDue) {
      return res.status(400).json({
        message: `Payment amount (INR ${payAmount}) exceeds balance due (INR ${invoice.balanceDue})`,
      });
    }
    if (method === 'UPI' && (!upiReference || String(upiReference).trim().length < 4)) {
      return res.status(400).json({ message: 'UPI transaction reference ID is required for UPI payments' });
    }

    const payment = await Payment.create({
      invoice: invoice._id,
      customer: invoice.customer,
      amount: payAmount,
      method,
      status: 'Paid',
      upiReference: method === 'UPI' ? String(upiReference).trim() : '',
      notes: notes ? String(notes).trim() : '',
      recordedBy: req.user._id,
      paidAt: new Date(),
    });

    await applySuccessfulPayment(invoice, payAmount, req.user._id);

    return res.status(201).json({
      message: `${method} payment recorded`,
      payment,
      invoice,
    });
  } catch (error) {
    next(error);
  }
}

async function createRazorpayOrderEndpoint(req, res, next) {
  try {
    if (!config.isRazorpayConfigured()) {
      return res.status(503).json({
        message: 'Razorpay online payments are not configured yet. Please use Cash or UPI recorded by the garage.',
        razorpayConfigured: false,
      });
    }

    const { invoiceId, amount } = req.body;
    const invoice = await Invoice.findById(invoiceId)
      .populate('vehicle', '_id')
      .populate('jobCard', '_id');
    if (!invoice || !invoice.vehicle || !invoice.jobCard) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    if (req.user.role === 'customer' && invoice.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'You can only pay your own invoices' });
    }

    if (invoice.paymentStatus === 'Paid' || invoice.balanceDue <= 0) {
      return res.status(400).json({ message: 'Invoice is already paid' });
    }

    const payAmount = amount ? roundCurrency(Number(amount)) : invoice.balanceDue;
    if (payAmount <= 0 || payAmount > invoice.balanceDue) {
      return res.status(400).json({ message: 'Invalid payment amount for this invoice' });
    }

    const order = await createRazorpayOrder({
      amountInRupees: payAmount,
      receipt: `${invoice.invoiceNumber}-${Date.now()}`,
      notes: {
        invoiceId: invoice._id.toString(),
        invoiceNumber: invoice.invoiceNumber,
      },
    });

    const payment = await Payment.create({
      invoice: invoice._id,
      customer: invoice.customer,
      amount: payAmount,
      method: 'Razorpay',
      status: 'Pending',
      razorpayOrderId: order.id,
      recordedBy: req.user._id,
    });

    return res.status(201).json({
      order,
      keyId: process.env.RAZORPAY_KEY_ID,
      paymentId: payment._id,
      invoiceNumber: invoice.invoiceNumber,
    });
  } catch (error) {
    next(error);
  }
}

async function verifyRazorpayPayment(req, res, next) {
  try {
    const { razorpay_order_id, razorpay_payment_id, razorpay_signature } = req.body;

    if (!razorpay_order_id || !razorpay_payment_id || !razorpay_signature) {
      return res.status(400).json({ message: 'Razorpay order ID, payment ID, and signature are required' });
    }

    const payment = await Payment.findOne({ razorpayOrderId: razorpay_order_id });
    if (!payment) {
      return res.status(404).json({ message: 'Payment order record not found' });
    }

    if (req.user.role === 'customer' && payment.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (payment.status === 'Paid') {
      return res.status(409).json({ message: 'This payment has already been verified and processed' });
    }

    const isSignatureValid = verifyRazorpaySignature({
      orderId: razorpay_order_id,
      paymentId: razorpay_payment_id,
      signature: razorpay_signature,
    });

    if (!isSignatureValid) {
      payment.status = 'Failed';
      payment.failureReason = 'Invalid Razorpay signature verification';
      await payment.save();
      return res.status(400).json({ message: 'Payment signature verification failed' });
    }

    const invoice = await Invoice.findById(payment.invoice);
    if (!invoice || invoice.balanceDue < payment.amount) {
      return res.status(409).json({ message: 'Invoice balance is no longer eligible for this payment' });
    }

    payment.status = 'Paid';
    payment.razorpayPaymentId = razorpay_payment_id;
    payment.razorpaySignature = razorpay_signature;
    payment.paidAt = new Date();
    await payment.save();

    await applySuccessfulPayment(invoice, payment.amount, req.user._id);

    return res.json({
      message: 'Payment verified and recorded',
      payment,
      invoice,
    });
  } catch (error) {
    next(error);
  }
}

async function recordRazorpayFailure(req, res, next) {
  try {
    const { razorpay_order_id, reason } = req.body;
    const payment = await Payment.findOne({ razorpayOrderId: razorpay_order_id });
    if (!payment) return res.status(404).json({ message: 'Payment order not found' });

    if (req.user.role === 'customer' && payment.customer.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }

    if (payment.status === 'Pending') {
      payment.status = 'Failed';
      payment.failureReason = reason ? String(reason).trim() : 'Checkout cancelled or payment failed';
      await payment.save();
    }

    return res.json({ message: 'Payment failure recorded', payment });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  listPayments,
  recordManualPayment,
  createRazorpayOrderEndpoint,
  verifyRazorpayPayment,
  recordRazorpayFailure,
};