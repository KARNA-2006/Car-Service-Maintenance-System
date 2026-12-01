import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { Car, ShieldCheck, Wrench, Headphones, User } from 'lucide-react';
import { useAuth } from '../context/AuthContext';

const DEMO_ACCOUNTS = [
  { label: 'Admin', email: 'admin@apexauto.local', pass: 'Admin@123', icon: ShieldCheck },
  { label: 'Mechanic', email: 'mechanic@apexauto.local', pass: 'Mechanic@123', icon: Wrench },
  { label: 'Customer', email: 'customer@apexauto.local', pass: 'Customer@123', icon: User },
  { label: 'Support', email: 'support@apexauto.local', pass: 'Support@123', icon: Headphones },
];

export default function LoginPage() {
  const [mode, setMode] = useState('login'); // 'login' | 'register' | 'otp' | 'forgot' | 'reset'
  const [form, setForm] = useState({
    name: '',
    email: '',
    password: '',
    phone: '',
    address: '',
    marketingOptOut: false,
  });
  const [otpCode, setOtpCode] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [resending, setResending] = useState(false);
  const [error, setError] = useState('');
  const [info, setInfo] = useState('');

  const { login, register, verifyOtp, sendOtp, forgotPassword, resetPassword } = useAuth();
  const navigate = useNavigate();

  const switchMode = (nextMode) => {
    setMode(nextMode);
    setError('');
    setInfo('');
  };

  const handleLogin = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      await login(form.email, form.password);
      navigate('/dashboard');
    } catch (err) {
      const data = err.response?.data;
      if (err.response?.status === 403 && data?.requiresVerification) {
        setOtpCode('');
        setInfo(data.message || 'Please enter the 6-digit OTP sent to your email.');
        setMode('otp');
      } else {
        setError(data?.message || 'Login failed');
      }
    } finally {
      setLoading(false);
    }
  };

  const handleRegister = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await register(form);
      setOtpCode('');
      setInfo(
        res.otpEmailStatus?.sent
          ? `Verification OTP sent to ${form.email}. Enter the 6-digit code below.`
          : 'Account created! SMTP is not configured—check your backend terminal for the 6-digit dev OTP.'
      );
      setMode('otp');
    } catch (err) {
      setError(err.response?.data?.message || 'Registration failed');
    } finally {
      setLoading(false);
    }
  };

  const handleVerifyOtp = async (e) => {
    e.preventDefault();
    setError('');
    setLoading(true);
    try {
      await verifyOtp(form.email, otpCode);
      navigate('/dashboard');
    } catch (err) {
      setError(err.response?.data?.message || 'OTP verification failed');
    } finally {
      setLoading(false);
    }
  };

  const handleResendOtp = async () => {
    setError('');
    setInfo('');
    setResending(true);
    try {
      const res = await sendOtp(form.email);
      setInfo(res.message || 'Verification OTP resent.');
    } catch (err) {
      setError(err.response?.data?.message || 'Could not resend OTP');
    } finally {
      setResending(false);
    }
  };

  const handleForgotPassword = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await forgotPassword(form.email);
      setOtpCode('');
      setNewPassword('');
      setInfo(res.message || 'If an account exists, a reset OTP has been sent.');
      setMode('reset');
    } catch (err) {
      setError(err.response?.data?.message || 'Failed to send reset OTP');
    } finally {
      setLoading(false);
    }
  };

  const handleResetPassword = async (e) => {
    e.preventDefault();
    setError('');
    setInfo('');
    setLoading(true);
    try {
      const res = await resetPassword(form.email, otpCode, newPassword);
      setOtpCode('');
      setNewPassword('');
      setForm((prev) => ({ ...prev, password: '' }));
      setInfo(res.message || 'Password reset successfully. Please sign in.');
      setMode('login');
    } catch (err) {
      setError(err.response?.data?.message || 'Password reset failed');
    } finally {
      setLoading(false);
    }
  };

  const quickFill = (acc) => {
    switchMode('login');
    setForm((prev) => ({ ...prev, email: acc.email, password: acc.pass }));
  };

  return (
    <div className="min-h-screen bg-slate-950 flex items-center justify-center p-4">
      <div className="w-full max-w-4xl grid md:grid-cols-5 rounded-2xl overflow-hidden border border-slate-800 bg-slate-900 shadow-2xl">
        {/* Left brand panel */}
        <div className="md:col-span-2 bg-gradient-to-b from-slate-900 to-slate-950 p-7 flex flex-col justify-between border-b md:border-b-0 md:border-r border-slate-800">
          <div>
            <div className="inline-flex items-center gap-2.5 px-3 py-1.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-400 text-xs font-semibold mb-5">
              <Car className="w-4 h-4" />
              ApexAuto Service Centre
            </div>
            <h1 className="text-2xl font-bold text-white leading-snug">
              Car Service & Maintenance System
            </h1>
            <p className="text-sm text-slate-400 mt-3 leading-relaxed">
              End-to-end single-garage workshop management: digital inspections, customer-authorized
              estimates, vehicle maintenance passports, invoicing, loyalty rewards, and real-time support.
            </p>
          </div>

          <div className="mt-8">
            <p className="text-xs font-semibold uppercase tracking-wider text-slate-400 mb-2.5">
              Demo Credentials (Quick Fill)
            </p>
            <div className="grid grid-cols-2 gap-2">
              {DEMO_ACCOUNTS.map((acc) => {
                const Icon = acc.icon;
                return (
                  <button
                    key={acc.label}
                    type="button"
                    onClick={() => quickFill(acc)}
                    className="flex items-center gap-2 px-3 py-2 rounded-lg bg-slate-800/80 hover:bg-slate-800 border border-slate-700 text-left transition"
                  >
                    <Icon className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                    <span className="text-xs font-medium text-slate-200">{acc.label}</span>
                  </button>
                );
              })}
            </div>
          </div>
        </div>

        {/* Right auth form */}
        <div className="md:col-span-3 p-7 flex flex-col justify-center">
          <div className="flex gap-2 mb-6 border-b border-slate-800 pb-3">
            <button
              type="button"
              onClick={() => switchMode('login')}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${mode === 'login' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
            >
              Sign In
            </button>
            <button
              type="button"
              onClick={() => switchMode('register')}
              className={`px-3 py-1.5 rounded-lg text-sm font-medium transition ${mode === 'register' ? 'bg-amber-500 text-slate-950' : 'text-slate-400 hover:text-white'
                }`}
            >
              Customer Registration
            </button>
          </div>

          {error && (
            <div className="mb-4 rounded-lg bg-red-500/10 border border-red-500/30 px-3.5 py-2.5 text-sm text-red-300">
              {error}
            </div>
          )}
          {info && (
            <div className="mb-4 rounded-lg bg-emerald-500/10 border border-emerald-500/30 px-3.5 py-2.5 text-sm text-emerald-300">
              {info}
            </div>
          )}

          {mode === 'login' && (
            <form onSubmit={handleLogin} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  className="input-field"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-slate-300">Password</label>
                  <button
                    type="button"
                    onClick={() => switchMode('forgot')}
                    className="text-xs text-amber-400 hover:text-amber-300"
                  >
                    Forgot password?
                  </button>
                </div>
                <input
                  type="password"
                  required
                  className="input-field"
                  placeholder="Enter password"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                {loading ? 'Signing in...' : 'Sign In'}
              </button>
            </form>
          )}

          {mode === 'register' && (
            <form onSubmit={handleRegister} className="space-y-3.5">
              <div className="grid sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Full Name</label>
                  <input
                    type="text"
                    required
                    minLength={2}
                    maxLength={80}
                    className="input-field"
                    value={form.name}
                    onChange={(e) => setForm({ ...form, name: e.target.value })}
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-300 mb-1">Phone</label>
                  <input
                    type="text"
                    className="input-field"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Email Address</label>
                <input
                  type="email"
                  required
                  className="input-field"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimum 8 characters"
                  className="input-field"
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">Address</label>
                <input
                  type="text"
                  className="input-field"
                  value={form.address}
                  onChange={(e) => setForm({ ...form, address: e.target.value })}
                />
              </div>
              <label className="flex items-center gap-2 text-xs text-slate-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={form.marketingOptOut}
                  onChange={(e) => setForm({ ...form, marketingOptOut: e.target.checked })}
                  className="rounded border-slate-700 bg-slate-900 text-amber-500"
                />
                Opt out of promotional offer emails
              </label>
              <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                {loading ? 'Creating account...' : 'Create Customer Account'}
              </button>
            </form>
          )}

          {mode === 'otp' && (
            <form onSubmit={handleVerifyOtp} className="space-y-4">
              <p className="text-sm text-slate-300">
                Enter the 6-digit verification OTP sent to <strong>{form.email}</strong> to complete your registration.
              </p>
              <input
                type="text"
                inputMode="numeric"
                pattern="\d{6}"
                maxLength={6}
                required
                className="input-field text-center text-lg tracking-widest"
                placeholder="123456"
                value={otpCode}
                onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
              />
              <div className="flex gap-2">
                <button type="submit" disabled={loading} className="btn-primary flex-1 py-2.5">
                  {loading ? 'Verifying...' : 'Verify & Complete Registration'}
                </button>
                <button
                  type="button"
                  disabled={resending}
                  onClick={handleResendOtp}
                  className="btn-secondary"
                >
                  {resending ? 'Sending...' : 'Resend OTP'}
                </button>
              </div>
            </form>
          )}

          {mode === 'forgot' && (
            <form onSubmit={handleForgotPassword} className="space-y-4">
              <p className="text-sm text-slate-300">
                Enter your registered email address and we will send you a 6-digit password reset OTP.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1.5">Email Address</label>
                <input
                  type="email"
                  required
                  className="input-field"
                  placeholder="you@example.com"
                  value={form.email}
                  onChange={(e) => setForm({ ...form, email: e.target.value })}
                />
              </div>
              <div className="flex gap-2">
                <button type="submit" disabled={loading} className="btn-primary flex-1 py-2.5">
                  {loading ? 'Sending...' : 'Send Reset OTP'}
                </button>
                <button
                  type="button"
                  onClick={() => switchMode('login')}
                  className="btn-secondary"
                >
                  Back
                </button>
              </div>
            </form>
          )}

          {mode === 'reset' && (
            <form onSubmit={handleResetPassword} className="space-y-4">
              <p className="text-sm text-slate-300">
                Enter the 6-digit reset OTP sent to <strong>{form.email}</strong> and choose a new password.
              </p>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">6-Digit OTP</label>
                <input
                  type="text"
                  inputMode="numeric"
                  pattern="\d{6}"
                  maxLength={6}
                  required
                  className="input-field text-center text-lg tracking-widest"
                  placeholder="123456"
                  value={otpCode}
                  onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))}
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-300 mb-1">
                  New Password (min 8 chars)
                </label>
                <input
                  type="password"
                  required
                  minLength={8}
                  placeholder="Minimum 8 characters"
                  className="input-field"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                />
              </div>
              <button type="submit" disabled={loading} className="btn-primary w-full py-2.5">
                {loading ? 'Resetting password...' : 'Reset Password'}
              </button>
            </form>
          )}
        </div>
      </div>
    </div>
  );
}