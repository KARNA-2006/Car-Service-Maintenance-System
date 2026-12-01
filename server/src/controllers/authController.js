const crypto = require('crypto');
const jwt = require('jsonwebtoken');
const User = require('../models/User');
const config = require('../config/env');
const { sendOtpEmail } = require('../services/emailService');

const MIN_PASSWORD_LENGTH = 8;
const OTP_EXPIRY_MINUTES = 10;
const OTP_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

function hashWithUserSalt(value, userId) {
  return crypto
    .createHash('sha256')
    .update(`${String(userId)}:${String(value)}`)
    .digest('hex');
}

function safeCompareHash(providedValue, storedHash, userId) {
  if (!providedValue || !storedHash) return false;
  const candidateHash = hashWithUserSalt(providedValue, userId);
  const a = Buffer.from(candidateHash, 'utf8');
  const b = Buffer.from(storedHash, 'utf8');
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

function generateSixDigitOtp() {
  return String(crypto.randomInt(100000, 1000000));
}

function signAccessToken(user) {
  return jwt.sign(
    {
      id: user._id,
      role: user.role,
      tokenVersion: user.tokenVersion || 0,
    },
    config.jwtAccessSecret,
    { expiresIn: config.jwtAccessExpiresIn || '15m' }
  );
}

function signRefreshToken(user) {
  return jwt.sign(
    {
      id: user._id,
      tokenVersion: user.tokenVersion || 0,
    },
    config.jwtRefreshSecret,
    { expiresIn: config.jwtRefreshExpiresIn || '7d' }
  );
}

function getRefreshCookieOptions(includeMaxAge = false) {
  const isProd = config.nodeEnv === 'production';
  const options = {
    httpOnly: true,
    secure: isProd,
    sameSite: isProd ? 'none' : 'lax',
    path: '/api/auth',
  };
  if (includeMaxAge) {
    options.maxAge = 7 * 24 * 60 * 60 * 1000;
  }
  return options;
}

function setRefreshCookie(res, refreshToken) {
  res.cookie('refreshToken', refreshToken, getRefreshCookieOptions(true));
}

function clearRefreshCookie(res) {
  res.clearCookie('refreshToken', getRefreshCookieOptions(false));
}

function sanitizeUser(user) {
  return {
    id: user._id,
    _id: user._id,
    name: user.name,
    email: user.email,
    phone: user.phone || '',
    address: user.address || '',
    role: user.role,
    isVerified: Boolean(user.isVerified),
    isActive: Boolean(user.isActive),
    loyaltyPoints: user.loyaltyPoints || 0,
    marketingOptOut: Boolean(user.marketingOptOut),
    reminderOptOut: Boolean(user.reminderOptOut),
    createdAt: user.createdAt,
  };
}

async function issueVerificationOtp(user) {
  const otp = generateSixDigitOtp();
  user.otpHash = hashWithUserSalt(otp, user._id);
  user.otpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);
  user.otpAttempts = 0;
  user.otpLastSentAt = new Date();
  await user.save();

  if (config.nodeEnv !== 'production' && !config.isSmtpConfigured()) {
    console.log(`[DEV VERIFY OTP - SMTP unconfigured] ${user.email}: ${otp}`);
  }

  return sendOtpEmail({
    to: user.email,
    name: user.name,
    otp,
    expiresInMinutes: OTP_EXPIRY_MINUTES,
    purpose: 'verification',
  });
}

async function register(req, res, next) {
  try {
    const name = String(req.body.name || '').trim();
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');
    const phone = String(req.body.phone || '').trim();
    const address = String(req.body.address || '').trim();
    const marketingOptOut = Boolean(req.body.marketingOptOut);

    if (!name || name.length < 2) {
      return res.status(400).json({ message: 'Name must be at least 2 characters long.' });
    }
    if (!email || !/^\S+@\S+\.\S+$/.test(email)) {
      return res.status(400).json({ message: 'Please provide a valid email address.' });
    }
    if (password.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        message: `Password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
    }

    const existing = await User.findOne({ email }).select(
      '+otpHash +otpExpiresAt +otpAttempts +otpLastSentAt'
    );

    if (existing) {
      if (existing.isVerified) {
        return res.status(409).json({ message: 'An account with this email already exists.' });
      }

      // Allow unverified account to re-register and receive a fresh OTP
      existing.name = name;
      existing.password = password;
      existing.phone = phone;
      existing.address = address;
      existing.marketingOptOut = marketingOptOut;
      const otpEmailStatus = await issueVerificationOtp(existing);

      return res.status(200).json({
        message: 'Verification OTP sent to your email.',
        requiresVerification: true,
        otpEmailStatus,
        user: sanitizeUser(existing),
      });
    }

    const user = await User.create({
      name,
      email,
      password,
      phone,
      address,
      role: 'customer',
      isVerified: false,
      isActive: true,
      marketingOptOut,
    });

    const otpEmailStatus = await issueVerificationOtp(user);

    return res.status(201).json({
      message: 'Account created. Please verify your email with the 6-digit OTP.',
      requiresVerification: true,
      otpEmailStatus,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
}

async function login(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const password = String(req.body.password || '');

    if (!email || !password) {
      return res.status(400).json({ message: 'Email and password are required.' });
    }

    const user = await User.findOne({ email }).select(
      '+password +refreshTokenHash +otpLastSentAt'
    );

    if (!user || !(await user.comparePassword(password))) {
      return res.status(401).json({ message: 'Invalid email or password.' });
    }

    if (!user.isActive) {
      return res.status(403).json({ message: 'Your account has been deactivated.' });
    }

    if (!user.isVerified) {
      const secondsSinceLastOtp = user.otpLastSentAt
        ? (Date.now() - new Date(user.otpLastSentAt).getTime()) / 1000
        : Infinity;

      if (secondsSinceLastOtp >= OTP_COOLDOWN_SECONDS) {
        await issueVerificationOtp(user);
      }

      return res.status(403).json({
        message: 'Email not verified. Please enter the 6-digit OTP sent to your email.',
        requiresVerification: true,
      });
    }

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);

    user.refreshTokenHash = hashWithUserSalt(refreshToken, user._id);
    await user.save();

    setRefreshCookie(res, refreshToken);

    return res.json({
      accessToken,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
}

async function refresh(req, res, next) {
  try {
    const incomingToken = req.cookies?.refreshToken;
    if (!incomingToken) {
      return res.status(401).json({ message: 'No refresh token provided.' });
    }

    let decoded;
    try {
      decoded = jwt.verify(incomingToken, config.jwtRefreshSecret);
    } catch {
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Invalid or expired refresh token.' });
    }

    const user = await User.findById(decoded.id).select('+refreshTokenHash');
    if (!user || !user.isActive || !user.isVerified) {
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Session invalid.' });
    }

    if ((user.tokenVersion || 0) !== decoded.tokenVersion) {
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Session revoked.' });
    }

    // Reuse detection: if token doesn't match stored hash, revoke all sessions immediately
    if (!safeCompareHash(incomingToken, user.refreshTokenHash, user._id)) {
      user.tokenVersion = (user.tokenVersion || 0) + 1;
      user.refreshTokenHash = undefined;
      await user.save();
      clearRefreshCookie(res);
      return res.status(401).json({ message: 'Refresh token reuse detected. Please log in again.' });
    }

    const newAccessToken = signAccessToken(user);
    const newRefreshToken = signRefreshToken(user);

    user.refreshTokenHash = hashWithUserSalt(newRefreshToken, user._id);
    await user.save();

    setRefreshCookie(res, newRefreshToken);

    return res.json({
      accessToken: newAccessToken,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
}

async function logout(req, res, next) {
  try {
    const incomingToken = req.cookies?.refreshToken;
    if (incomingToken) {
      try {
        const decoded = jwt.verify(incomingToken, config.jwtRefreshSecret);
        const user = await User.findById(decoded.id).select('+refreshTokenHash');
        if (user) {
          user.tokenVersion = (user.tokenVersion || 0) + 1;
          user.refreshTokenHash = undefined;
          await user.save();
        }
      } catch {
        // Ignore invalid/expired token on logout and still clear cookie
      }
    }

    clearRefreshCookie(res);
    return res.json({ message: 'Logged out successfully.' });
  } catch (error) {
    next(error);
  }
}

async function sendOtp(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const user = await User.findOne({ email }).select('+otpLastSentAt');
    if (!user) {
      return res.status(404).json({ message: 'No account found with that email.' });
    }
    if (user.isVerified) {
      return res.status(400).json({ message: 'Account is already verified. Please sign in.' });
    }

    const secondsSinceLast = user.otpLastSentAt
      ? (Date.now() - new Date(user.otpLastSentAt).getTime()) / 1000
      : Infinity;

    if (secondsSinceLast < OTP_COOLDOWN_SECONDS) {
      const wait = Math.ceil(OTP_COOLDOWN_SECONDS - secondsSinceLast);
      return res.status(429).json({
        message: `Please wait ${wait}s before requesting another OTP.`,
      });
    }

    const otpEmailStatus = await issueVerificationOtp(user);
    return res.json({
      message: 'A new 6-digit verification OTP has been sent.',
      otpEmailStatus,
    });
  } catch (error) {
    next(error);
  }
}

async function verifyOtp(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();

    if (!email || !otp) {
      return res.status(400).json({ message: 'Email and 6-digit OTP are required.' });
    }

    const user = await User.findOne({ email }).select(
      '+otpHash +otpExpiresAt +otpAttempts +refreshTokenHash'
    );

    if (!user) {
      return res.status(404).json({ message: 'Account not found.' });
    }

    if (user.isVerified) {
      return res.status(400).json({ message: 'Account is already verified. Please sign in.' });
    }

    if (!user.otpHash || !user.otpExpiresAt || new Date() > new Date(user.otpExpiresAt)) {
      return res.status(400).json({ message: 'OTP has expired. Please request a new one.' });
    }

    if ((user.otpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
      user.otpHash = undefined;
      user.otpExpiresAt = undefined;
      await user.save();
      return res.status(400).json({
        message: 'Maximum OTP attempts exceeded. Please request a new OTP.',
      });
    }

    if (!safeCompareHash(otp, user.otpHash, user._id)) {
      user.otpAttempts = (user.otpAttempts || 0) + 1;
      await user.save();
      const remaining = Math.max(0, MAX_OTP_ATTEMPTS - user.otpAttempts);
      return res.status(400).json({
        message: `Invalid OTP. ${remaining} attempt(s) remaining.`,
      });
    }

    user.isVerified = true;
    user.otpHash = undefined;
    user.otpExpiresAt = undefined;
    user.otpAttempts = 0;

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    user.refreshTokenHash = hashWithUserSalt(refreshToken, user._id);
    await user.save();

    setRefreshCookie(res, refreshToken);

    return res.json({
      message: 'Email verified successfully.',
      accessToken,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
}

async function forgotPassword(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    if (!email) {
      return res.status(400).json({ message: 'Email is required.' });
    }

    const genericMsg = 'If an account exists for that email, a 6-digit password reset OTP has been sent.';
    const user = await User.findOne({ email }).select(
      '+resetOtpHash +resetOtpExpiresAt +resetOtpAttempts +resetOtpLastSentAt'
    );

    if (!user || !user.isActive) {
      return res.json({ message: genericMsg });
    }

    const secondsSinceLast = user.resetOtpLastSentAt
      ? (Date.now() - new Date(user.resetOtpLastSentAt).getTime()) / 1000
      : Infinity;

    if (secondsSinceLast < OTP_COOLDOWN_SECONDS) {
      return res.json({ message: genericMsg });
    }

    const otp = generateSixDigitOtp();
    user.resetOtpHash = hashWithUserSalt(otp, user._id);
    user.resetOtpExpiresAt = new Date(Date.now() + OTP_EXPIRY_MINUTES * 60 * 1000);
    user.resetOtpAttempts = 0;
    user.resetOtpLastSentAt = new Date();
    await user.save();

    if (config.nodeEnv !== 'production' && !config.isSmtpConfigured()) {
      console.log(`[DEV RESET OTP - SMTP unconfigured] ${user.email}: ${otp}`);
    }

    await sendOtpEmail({
      to: user.email,
      name: user.name,
      otp,
      expiresInMinutes: OTP_EXPIRY_MINUTES,
      purpose: 'password-reset',
    });

    return res.json({ message: genericMsg });
  } catch (error) {
    next(error);
  }
}

async function resetPassword(req, res, next) {
  try {
    const email = String(req.body.email || '').trim().toLowerCase();
    const otp = String(req.body.otp || '').trim();
    const newPassword = String(req.body.newPassword || '');

    if (!email || !otp || !newPassword) {
      return res.status(400).json({ message: 'Email, OTP, and new password are required.' });
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
    }

    const user = await User.findOne({ email }).select(
      '+resetOtpHash +resetOtpExpiresAt +resetOtpAttempts +refreshTokenHash'
    );

    if (
      !user ||
      !user.resetOtpHash ||
      !user.resetOtpExpiresAt ||
      new Date() > new Date(user.resetOtpExpiresAt)
    ) {
      return res.status(400).json({ message: 'Invalid or expired reset OTP.' });
    }

    if ((user.resetOtpAttempts || 0) >= MAX_OTP_ATTEMPTS) {
      user.resetOtpHash = undefined;
      user.resetOtpExpiresAt = undefined;
      await user.save();
      return res.status(400).json({
        message: 'Maximum OTP attempts exceeded. Please request a new reset OTP.',
      });
    }

    if (!safeCompareHash(otp, user.resetOtpHash, user._id)) {
      user.resetOtpAttempts = (user.resetOtpAttempts || 0) + 1;
      await user.save();
      return res.status(400).json({ message: 'Invalid reset OTP.' });
    }

    user.password = newPassword;
    user.isVerified = true;
    user.resetOtpHash = undefined;
    user.resetOtpExpiresAt = undefined;
    user.resetOtpAttempts = 0;
    user.refreshTokenHash = undefined;
    user.tokenVersion = (user.tokenVersion || 0) + 1;
    await user.save();

    clearRefreshCookie(res);

    return res.json({ message: 'Password reset successfully. Please sign in with your new password.' });
  } catch (error) {
    next(error);
  }
}

async function getMe(req, res) {
  return res.json({ user: sanitizeUser(req.user) });
}

async function updateProfile(req, res, next) {
  try {
    const user = await User.findById(req.user._id);
    if (!user) {
      return res.status(404).json({ message: 'User not found.' });
    }

    if (req.body.name !== undefined) {
      const name = String(req.body.name).trim();
      if (name.length < 2) {
        return res.status(400).json({ message: 'Name must be at least 2 characters long.' });
      }
      user.name = name;
    }

    if (req.body.phone !== undefined) {
      user.phone = String(req.body.phone).trim();
    }

    if (req.body.address !== undefined) {
      user.address = String(req.body.address).trim();
    }

    if (req.body.marketingOptOut !== undefined) {
      user.marketingOptOut = Boolean(req.body.marketingOptOut);
    }

    if (req.body.reminderOptOut !== undefined) {
      user.reminderOptOut = Boolean(req.body.reminderOptOut);
    }

    await user.save();
    return res.json({
      message: 'Profile updated successfully.',
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
}

async function changePassword(req, res, next) {
  try {
    const currentPassword = String(req.body.currentPassword || '');
    const newPassword = String(req.body.newPassword || '');

    if (!currentPassword || !newPassword) {
      return res.status(400).json({ message: 'Current password and new password are required.' });
    }

    if (newPassword.length < MIN_PASSWORD_LENGTH) {
      return res.status(400).json({
        message: `New password must be at least ${MIN_PASSWORD_LENGTH} characters long.`,
      });
    }

    const user = await User.findById(req.user._id).select('+password +refreshTokenHash');
    if (!user || !(await user.comparePassword(currentPassword))) {
      return res.status(401).json({ message: 'Current password is incorrect.' });
    }

    user.password = newPassword;
    user.tokenVersion = (user.tokenVersion || 0) + 1;

    const accessToken = signAccessToken(user);
    const refreshToken = signRefreshToken(user);
    user.refreshTokenHash = hashWithUserSalt(refreshToken, user._id);
    await user.save();

    setRefreshCookie(res, refreshToken);

    return res.json({
      message: 'Password updated successfully.',
      accessToken,
      user: sanitizeUser(user),
    });
  } catch (error) {
    next(error);
  }
}

module.exports = {
  register,
  login,
  refresh,
  logout,
  getMe,
  updateProfile,
  changePassword,
  sendOtp,
  verifyOtp,
  forgotPassword,
  resetPassword,
};