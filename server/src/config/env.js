const dotenv = require('dotenv');
const path = require('path');

dotenv.config({ path: path.resolve(__dirname, '../../.env') });

function isNonEmpty(value) {
  return typeof value === 'string' && value.trim().length > 0;
}

function requireEnv(name) {
  const value = process.env[name];
  if (!isNonEmpty(value)) {
    throw new Error(`FATAL: Missing required environment variable ${name}`);
  }
  return value.trim();
}

function isSmtpConfigured() {
  return (
    isNonEmpty(process.env.SMTP_HOST) &&
    isNonEmpty(process.env.SMTP_PORT) &&
    isNonEmpty(process.env.SMTP_USER) &&
    isNonEmpty(process.env.SMTP_PASS)
  );
}

function isRazorpayConfigured() {
  return (
    isNonEmpty(process.env.RAZORPAY_KEY_ID) &&
    isNonEmpty(process.env.RAZORPAY_KEY_SECRET)
  );
}

const jwtAccessSecret = requireEnv('JWT_ACCESS_SECRET');
const jwtRefreshSecret = requireEnv('JWT_REFRESH_SECRET');

if (jwtAccessSecret === jwtRefreshSecret) {
  throw new Error('FATAL: JWT_ACCESS_SECRET and JWT_REFRESH_SECRET must be distinct.');
}

if (jwtAccessSecret.length < 64 || jwtRefreshSecret.length < 64) {
  throw new Error('FATAL: JWT secrets must be at least 64 characters long.');
}

module.exports = {
  port: Number(process.env.PORT) || 5000,
  nodeEnv: process.env.NODE_ENV || 'development',
  mongoUri: process.env.MONGODB_URI || 'mongodb://127.0.0.1:27017/csms_garage',

  // Strict Dual-Token JWT Configuration (no secret fallbacks)
  jwtAccessSecret,
  jwtAccessExpiresIn: process.env.JWT_ACCESS_EXPIRES_IN || '15m',
  jwtRefreshSecret,
  jwtRefreshExpiresIn: process.env.JWT_REFRESH_EXPIRES_IN || '7d',

  frontendUrl: process.env.FRONTEND_URL || 'http://localhost:5173',
  reminderCronSchedule: process.env.REMINDER_CRON_SCHEDULE || '0 8 * * *',
  isSmtpConfigured,
  isRazorpayConfigured,
};