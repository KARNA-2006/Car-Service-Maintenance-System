const Razorpay = require('razorpay');
const crypto = require('crypto');
const config = require('../config/env');

let razorpayInstance = null;

function getRazorpayClient() {
  if (!config.isRazorpayConfigured()) {
    return null;
  }

  if (!razorpayInstance) {
    razorpayInstance = new Razorpay({
      key_id: process.env.RAZORPAY_KEY_ID,
      key_secret: process.env.RAZORPAY_KEY_SECRET,
    });
  }

  return razorpayInstance;
}

async function createRazorpayOrder({ amountInRupees, receipt, notes = {} }) {
  const client = getRazorpayClient();
  if (!client) {
    const err = new Error('Razorpay payment gateway is not configured on the server');
    err.statusCode = 503;
    throw err;
  }

  const amountInPaise = Math.round(Number(amountInRupees) * 100);
  if (amountInPaise < 100) {
    const err = new Error('Minimum online payment amount is INR 1.00');
    err.statusCode = 400;
    throw err;
  }

  return client.orders.create({
    amount: amountInPaise,
    currency: 'INR',
    receipt,
    notes,
  });
}

function verifyRazorpaySignature({ orderId, paymentId, signature }) {
  if (!config.isRazorpayConfigured()) {
    return false;
  }
  const body = `${orderId}|${paymentId}`;
  const expectedSignature = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(body)
    .digest('hex');

  const expectedBuf = Buffer.from(expectedSignature, 'utf8');
  const providedBuf = Buffer.from(String(signature || ''), 'utf8');
  if (expectedBuf.length !== providedBuf.length) {
    return false;
  }
  return crypto.timingSafeEqual(expectedBuf, providedBuf);
}

module.exports = {
  createRazorpayOrder,
  verifyRazorpaySignature,
};
