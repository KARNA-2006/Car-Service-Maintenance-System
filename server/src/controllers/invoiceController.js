const Invoice = require('../models/Invoice');
const JobCard = require('../models/JobCard');
const Estimate = require('../models/Estimate');
const Offer = require('../models/Offer');
const User = require('../models/User');
const Vehicle = require('../models/Vehicle');
const RewardTransaction = require('../models/RewardTransaction');
const GarageSetting = require('../models/GarageSetting');
const { generateRef, roundCurrency } = require('../utils/codeGenerator');
const { generateInvoicePdfBuffer } = require('../services/pdfService');
const { sendInvoiceEmail } = require('../services/emailService');

async function validateAndComputeCoupon(code, subtotal, customerId, requestedServiceIds) {
  if (!code) return { discount: 0, offer: null };

  const offer = await Offer.findOne({ code: String(code).trim().toUpperCase(), isActive: true });
  if (!offer) {
    const err = new Error('Coupon code is invalid or inactive');
    err.statusCode = 400;
    throw err;
  }

  const now = new Date();
  if (now < offer.startDate || now > offer.expiryDate) {
    const err = new Error('Coupon code has expired or is not active yet');
    err.statusCode = 400;
    throw err;
  }

  if (subtotal < (offer.minOrderAmount || 0)) {
    const err = new Error(`Minimum order amount for ${offer.code} is INR ${offer.minOrderAmount}`);
    err.statusCode = 400;
    throw err;
  }

  if (
    Array.isArray(offer.eligibleCustomers) &&
    offer.eligibleCustomers.length > 0 &&
    !offer.eligibleCustomers.some((id) => id.toString() === customerId.toString())
  ) {
    const err = new Error('This coupon is not applicable to your account');
    err.statusCode = 403;
    throw err;
  }

  if (Array.isArray(offer.eligibleServices) && offer.eligibleServices.length > 0) {
    const hasMatch = requestedServiceIds.some((sid) =>
      offer.eligibleServices.some((es) => es.toString() === sid.toString())
    );
    if (!hasMatch) {
      const err = new Error('This coupon does not apply to the services in this job');
      err.statusCode = 400;
      throw err;
    }
  }

  let discount =
    offer.discountType === 'percentage'
      ? (subtotal * offer.discountValue) / 100
      : offer.discountValue;

  if (offer.maxDiscountAmount && offer.maxDiscountAmount > 0) {
    discount = Math.min(discount, offer.maxDiscountAmount);
  }
  discount = roundCurrency(Math.min(subtotal, discount));

  return { discount, offer };
}

async function listInvoices(req, res, next) {
  try {
    const filter = {};
    if (req.user.role === 'customer') {
      filter.customer = req.user._id;
    }
    if (req.query.paymentStatus) {
      filter.paymentStatus = req.query.paymentStatus;
    }

    const rawInvoices = await Invoice.find(filter)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year')
      .populate('booking', 'bookingNumber status')
      .populate('jobCard', 'jobNumber status')
      .sort({ createdAt: -1 });

    // Exclude orphaned invoices whose vehicle or job card was deleted from MongoDB
    const invoices = rawInvoices.filter((inv) => inv.vehicle && inv.jobCard);

    return res.json({ invoices });
  } catch (error) {
    next(error);
  }
}

async function getInvoiceById(req, res, next) {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customer', 'name email phone address')
      .populate('vehicle')
      .populate('booking')
      .populate('jobCard');

    if (!invoice || !invoice.vehicle || !invoice.jobCard) {
      return res.status(404).json({ message: 'Invoice not found' });
    }

    if (req.user.role === 'customer' && invoice.customer._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied to this invoice' });
    }
    if (req.user.role === 'mechanic') {
      return res.status(403).json({ message: 'Mechanics cannot access billing invoices' });
    }

    return res.json({ invoice });
  } catch (error) {
    next(error);
  }
}

async function generateInvoice(req, res, next) {
  try {
    const { jobCardId, couponCode = '', redeemPoints = 0, sendEmail = true } = req.body;
    const jobCard = await JobCard.findById(jobCardId);
    if (!jobCard) return res.status(404).json({ message: 'Job card not found' });

    if (!['Quality Check', 'Completed', 'Delivered'].includes(jobCard.status)) {
      return res.status(400).json({
        message: 'Invoice can only be generated after repair work reaches Quality Check or Completed',
      });
    }

    const existing = await Invoice.findOne({ jobCard: jobCard._id });
    if (existing) {
      return res.status(409).json({ message: 'An invoice has already been generated for this job card' });
    }

    const approvedEstimate = await Estimate.findOne({
      jobCard: jobCard._id,
      status: 'Approved',
    }).sort({ version: -1 });

    if (!approvedEstimate) {
      return res.status(400).json({
        message: 'Cannot generate invoice without a customer-approved estimate',
      });
    }

    const settings = await GarageSetting.getSettings();
    const customer = await User.findById(jobCard.customer);
    const vehicle = await Vehicle.findById(jobCard.vehicle);

    if (!customer || !vehicle) {
      return res.status(400).json({ message: 'Associated customer or vehicle no longer exists' });
    }

    // Strictly bill only customer-authorized items
    const items = approvedEstimate.items
      .filter((item) => item.approved !== false)
      .map((item) => ({
        title: item.title,
        itemType: item.itemType,
        quantity: item.quantity,
        partsCost: item.partsCost,
        laborCost: item.laborCost,
        lineTotal: item.lineTotal,
      }));

    const subtotal = roundCurrency(items.reduce((sum, i) => sum + i.lineTotal, 0));
    const serviceIds = jobCard.requestedServices.map((s) => s.service).filter(Boolean);

    const { discount: couponDiscount } = await validateAndComputeCoupon(
      couponCode,
      subtotal,
      customer._id,
      serviceIds
    );

    const requestedPoints = Math.max(0, Math.floor(Number(redeemPoints) || 0));
    let pointsRedeemed = 0;
    let pointsDiscount = 0;

    if (requestedPoints > 0) {
      if (requestedPoints > customer.loyaltyPoints) {
        return res.status(400).json({ message: 'Insufficient loyalty points balance' });
      }
      const maxRedeemAmount = roundCurrency(
        ((subtotal - couponDiscount) * (settings.maxRedeemPercentage || 30)) / 100
      );
      const maxPointsAllowed = Math.floor(maxRedeemAmount / (settings.pointValueInRupees || 1));
      if (requestedPoints > maxPointsAllowed) {
        return res.status(400).json({
          message: `Maximum redeemable points for this invoice is ${maxPointsAllowed}`,
        });
      }
      pointsRedeemed = requestedPoints;
      pointsDiscount = roundCurrency(pointsRedeemed * (settings.pointValueInRupees || 1));
    }

    const discountTotal = roundCurrency(Math.min(subtotal, couponDiscount + pointsDiscount));
    const taxableAmount = roundCurrency(Math.max(0, subtotal - discountTotal));
    const taxRate = settings.taxRate ?? 18;
    const taxAmount = roundCurrency((taxableAmount * taxRate) / 100);
    const grandTotal = roundCurrency(taxableAmount + taxAmount);

    const invoice = await Invoice.create({
      invoiceNumber: generateRef('INV'),
      booking: jobCard.booking,
      jobCard: jobCard._id,
      customer: customer._id,
      vehicle: vehicle._id,
      estimate: approvedEstimate._id,
      items,
      subtotal,
      couponCode: couponCode ? String(couponCode).trim().toUpperCase() : '',
      couponDiscount,
      pointsRedeemed,
      pointsDiscount,
      discountTotal,
      taxRate,
      taxAmount,
      grandTotal,
      amountPaid: 0,
      balanceDue: grandTotal,
      paymentStatus: grandTotal === 0 ? 'Paid' : 'Pending',
      issuedBy: req.user._id,
    });

    if (pointsRedeemed > 0) {
      customer.loyaltyPoints = Math.max(0, customer.loyaltyPoints - pointsRedeemed);
      await customer.save();
      await RewardTransaction.create({
        customer: customer._id,
        invoice: invoice._id,
        type: 'redeemed',
        points: -pointsRedeemed,
        balanceAfter: customer.loyaltyPoints,
        description: `Redeemed on Invoice ${invoice.invoiceNumber}`,
        createdBy: req.user._id,
      });
    }

    let emailResult = { sent: false, skipped: true };
    if (sendEmail) {
      const pdfBuffer = await generateInvoicePdfBuffer({ invoice, customer, vehicle, settings });
      emailResult = await sendInvoiceEmail({
        to: customer.email,
        customerName: customer.name,
        invoice,
        vehicle,
        pdfBuffer,
      });
      if (emailResult.sent) {
        invoice.lastEmailSentAt = new Date();
        invoice.emailSendCount = 1;
        await invoice.save();
      }
    }

    const populated = await Invoice.findById(invoice._id)
      .populate('customer', 'name email phone')
      .populate('vehicle', 'registrationNumber make model year')
      .populate('jobCard', 'jobNumber status');

    return res.status(201).json({
      message: 'Invoice generated',
      invoice: populated,
      emailResult,
    });
  } catch (error) {
    next(error);
  }
}

async function downloadInvoicePdf(req, res, next) {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customer', 'name email phone address')
      .populate('vehicle');

    if (!invoice || !invoice.vehicle) return res.status(404).json({ message: 'Invoice not found' });

    if (req.user.role === 'customer' && invoice.customer._id.toString() !== req.user._id.toString()) {
      return res.status(403).json({ message: 'Access denied' });
    }
    if (req.user.role === 'mechanic') {
      return res.status(403).json({ message: 'Access denied' });
    }

    const settings = await GarageSetting.getSettings();
    const pdfBuffer = await generateInvoicePdfBuffer({
      invoice,
      customer: invoice.customer,
      vehicle: invoice.vehicle,
      settings,
    });

    res.setHeader('Content-Type', 'application/pdf');
    res.setHeader('Content-Disposition', `attachment; filename="${invoice.invoiceNumber}.pdf"`);
    return res.send(pdfBuffer);
  } catch (error) {
    next(error);
  }
}

async function resendInvoiceEmail(req, res, next) {
  try {
    const invoice = await Invoice.findById(req.params.id)
      .populate('customer', 'name email')
      .populate('vehicle');

    if (!invoice || !invoice.vehicle) return res.status(404).json({ message: 'Invoice not found' });

    if (invoice.lastEmailSentAt && !req.body.force) {
      const secondsSinceLast = (Date.now() - new Date(invoice.lastEmailSentAt).getTime()) / 1000;
      if (secondsSinceLast < 60) {
        return res.status(429).json({
          message: 'Invoice email was sent recently. Please wait 60 seconds to avoid accidental duplicate sends.',
        });
      }
    }

    const settings = await GarageSetting.getSettings();
    const pdfBuffer = await generateInvoicePdfBuffer({
      invoice,
      customer: invoice.customer,
      vehicle: invoice.vehicle,
      settings,
    });

    const emailResult = await sendInvoiceEmail({
      to: invoice.customer.email,
      customerName: invoice.customer.name,
      invoice,
      vehicle: invoice.vehicle,
      pdfBuffer,
    });

    if (emailResult.sent) {
      invoice.lastEmailSentAt = new Date();
      invoice.emailSendCount += 1;
      await invoice.save();
    }

    return res.json({
      message: emailResult.sent ? 'Invoice email sent' : emailResult.reason || 'Email not sent',
      emailResult,
      invoice,
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  validateAndComputeCoupon,
  listInvoices,
  getInvoiceById,
  generateInvoice,
  downloadInvoicePdf,
  resendInvoiceEmail,
};