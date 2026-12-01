import { useState, useEffect } from 'react';
import { ShieldCheck, KeyRound, MailCheck } from 'lucide-react';
import api from '../api/client';
import { useAuth } from '../context/AuthContext';

export default function ProfilePage() {
  const { user, refreshUser, integrations } = useAuth();
  const [profile, setProfile] = useState({
    name: user?.name || '',
    phone: user?.phone || '',
    address: user?.address || '',
    marketingOptOut: Boolean(user?.marketingOptOut),
    maintenanceRemindersOptOut: Boolean(user?.maintenanceRemindersOptOut),
  });
  const [passwords, setPasswords] = useState({ currentPassword: '', newPassword: '' });
  const [otpCode, setOtpCode] = useState('');
  const [cooldown, setCooldown] = useState(0);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    if (cooldown <= 0) return undefined;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleSaveProfile = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.put('/auth/profile', profile);
      await refreshUser();
      setMessage('Profile & notification preferences updated');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update profile');
    }
  };

  const handleSendOtp = async () => {
    setError('');
    setMessage('');
    try {
      const res = await api.post('/auth/send-otp', { email: user.email });
      setMessage(res.data.message);
      setCooldown(60);
    } catch (err) {
      setError(err.response?.data?.message || 'Could not send OTP');
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      const res = await api.post('/auth/verify-otp', { email: user.email, otp: otpCode });
      await refreshUser();
      setOtpCode('');
      setMessage(res.data.message);
    } catch (err) {
      setError(err.response?.data?.message || 'OTP verification failed');
    }
  };

  const handleChangePassword = async (e) => {
    e.preventDefault();
    setError('');
    setMessage('');
    try {
      await api.put('/auth/change-password', passwords);
      setPasswords({ currentPassword: '', newPassword: '' });
      setMessage('Password updated successfully');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to update password');
    }
  };

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <h1 className="text-xl font-bold text-white">Account Profile & Verification</h1>
        <p className="text-sm text-slate-400">
          Manage your contact details, email preferences, OTP verification, and password.
        </p>
      </div>

      {message && (
        <div className="rounded-lg bg-emerald-500/10 border border-emerald-500/30 p-3 text-sm text-emerald-300">
          {message}
        </div>
      )}
      {error && (
        <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-3 text-sm text-red-300">
          {error}
        </div>
      )}

      {/* OTP Verification Card */}
      <div className="card p-5 space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <MailCheck className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm font-semibold text-white">Email OTP Verification</h2>
          </div>
          <span
            className={`text-xs px-2.5 py-0.5 rounded-full border ${user?.isVerified
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                : 'bg-amber-500/15 text-amber-300 border-amber-500/30'
              }`}
          >
            {user?.isVerified ? 'Verified Account' : 'Unverified'}
          </span>
        </div>

        {!user?.isVerified && (
          <div className="space-y-3 pt-1">
            {!integrations.smtpConfigured && (
              <p className="text-xs text-amber-300">
                Note: SMTP is not configured on the server yet. Configure SMTP in <code>server/.env</code> to
                deliver OTP emails (in local dev, OTP is also printed to the server console).
              </p>
            )}
            <div className="flex flex-wrap gap-2 items-center">
              <button
                type="button"
                disabled={cooldown > 0}
                onClick={handleSendOtp}
                className="btn-secondary text-xs"
              >
                {cooldown > 0 ? `Resend OTP (${cooldown}s)` : 'Send / Resend OTP'}
              </button>
              <form onSubmit={handleVerifyOtp} className="flex gap-2">
                <input
                  type="text"
                  maxLength={6}
                  required
                  placeholder="Enter 6-digit OTP"
                  className="input-field text-xs w-40"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value)}
                />
                <button type="submit" className="btn-primary text-xs">
                  Verify OTP
                </button>
              </form>
            </div>
          </div>
        )}
      </div>

      {/* Profile Form */}
      <form onSubmit={handleSaveProfile} className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <ShieldCheck className="w-4 h-4 text-amber-400" /> Profile & Email Preferences
        </h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Full Name</label>
            <input
              type="text"
              required
              className="input-field"
              value={profile.name}
              onChange={(e) => setProfile({ ...profile, name: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">Phone</label>
            <input
              type="text"
              className="input-field"
              value={profile.phone}
              onChange={(e) => setProfile({ ...profile, phone: e.target.value })}
            />
          </div>
        </div>
        <div>
          <label className="block text-xs text-slate-300 mb-1">Address</label>
          <input
            type="text"
            className="input-field"
            value={profile.address}
            onChange={(e) => setProfile({ ...profile, address: e.target.value })}
          />
        </div>

        {user?.role === 'customer' && (
          <div className="space-y-2 pt-2 border-t border-slate-800">
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={profile.marketingOptOut}
                onChange={(e) => setProfile({ ...profile, marketingOptOut: e.target.checked })}
              />
              Opt out of Promotional Offer emails
            </label>
            <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
              <input
                type="checkbox"
                checked={profile.maintenanceRemindersOptOut}
                onChange={(e) => setProfile({ ...profile, maintenanceRemindersOptOut: e.target.checked })}
              />
              Opt out of Maintenance Reminder emails
            </label>
          </div>
        )}

        <button type="submit" className="btn-primary text-xs">
          Save Profile
        </button>
      </form>

      {/* Change Password */}
      <form onSubmit={handleChangePassword} className="card p-5 space-y-4">
        <h2 className="text-sm font-semibold text-white flex items-center gap-2">
          <KeyRound className="w-4 h-4 text-amber-400" /> Change Password
        </h2>
        <div className="grid sm:grid-cols-2 gap-3">
          <div>
            <label className="block text-xs text-slate-300 mb-1">Current Password</label>
            <input
              type="password"
              required
              className="input-field"
              value={passwords.currentPassword}
              onChange={(e) => setPasswords({ ...passwords, currentPassword: e.target.value })}
            />
          </div>
          <div>
            <label className="block text-xs text-slate-300 mb-1">New Password (min 8 chars)</label>
            <input
              type="password"
              required
              minLength={8}
              className="input-field"
              value={passwords.newPassword}
              onChange={(e) => setPasswords({ ...passwords, newPassword: e.target.value })}
            />
          </div>
        </div>
        <button type="submit" className="btn-secondary text-xs">
          Update Password
        </button>
      </form>
    </div>
  );
}
