import { createContext, useContext, useState, useEffect, useCallback, useRef } from 'react';
import api, { setAccessToken } from '../api/client';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('csms_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState(true);
  const [integrations, setIntegrations] = useState({
    smtpConfigured: false,
    razorpayConfigured: false,
  });
  const [garageSettings, setGarageSettings] = useState(null);
  const refreshInFlightRef = useRef(null);

  const clearSession = useCallback(() => {
    setAccessToken(null);
    localStorage.removeItem('csms_user');
    setUser(null);
  }, []);

  const fetchSystemAndUser = useCallback(async () => {
    try {
      // Deduplicate concurrent refresh calls (e.g., React StrictMode double-mount)
      if (!refreshInFlightRef.current) {
        refreshInFlightRef.current = api.post('/auth/refresh').finally(() => {
          refreshInFlightRef.current = null;
        });
      }

      const refreshRes = await refreshInFlightRef.current;
      setAccessToken(refreshRes.data.accessToken);

      const [meRes, settingsRes] = await Promise.all([
        api.get('/auth/me'),
        api.get('/settings'),
      ]);

      setUser(meRes.data.user);
      localStorage.setItem('csms_user', JSON.stringify(meRes.data.user));
      setGarageSettings(settingsRes.data.settings);
      setIntegrations(settingsRes.data.integrations);
    } catch {
      clearSession();
    } finally {
      setLoading(false);
    }
  }, [clearSession]);

  useEffect(() => {
    fetchSystemAndUser();
  }, [fetchSystemAndUser]);

  const login = async (email, password) => {
    const res = await api.post('/auth/login', { email, password });
    setAccessToken(res.data.accessToken);
    localStorage.setItem('csms_user', JSON.stringify(res.data.user));
    setUser(res.data.user);

    const settingsRes = await api.get('/settings');
    setGarageSettings(settingsRes.data.settings);
    setIntegrations(settingsRes.data.integrations);
    return res.data;
  };

  // Does NOT log the user in yet; returns { requiresVerification: true, user, ... }
  const register = async (payload) => {
    const res = await api.post('/auth/register', payload);
    return res.data;
  };

  // Completes registration/verification and logs the user in
  const verifyOtp = async (email, otp) => {
    const res = await api.post('/auth/verify-otp', { email, otp });
    setAccessToken(res.data.accessToken);
    localStorage.setItem('csms_user', JSON.stringify(res.data.user));
    setUser(res.data.user);

    const settingsRes = await api.get('/settings');
    setGarageSettings(settingsRes.data.settings);
    setIntegrations(settingsRes.data.integrations);
    return res.data;
  };

  const sendOtp = async (email) => {
    const res = await api.post('/auth/send-otp', { email });
    return res.data;
  };

  const forgotPassword = async (email) => {
    const res = await api.post('/auth/forgot-password', { email });
    return res.data;
  };

  const resetPassword = async (email, otp, newPassword) => {
    const res = await api.post('/auth/reset-password', { email, otp, newPassword });
    return res.data;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } catch {
      // Ignore network errors on logout and still clear local state
    } finally {
      clearSession();
    }
  };

  const refreshUser = async () => {
    const res = await api.get('/auth/me');
    setUser(res.data.user);
    localStorage.setItem('csms_user', JSON.stringify(res.data.user));
    return res.data.user;
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        setUser,
        loading,
        login,
        register,
        verifyOtp,
        sendOtp,
        forgotPassword,
        resetPassword,
        logout,
        refreshUser,
        integrations,
        garageSettings,
        refreshSystem: fetchSystemAndUser,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}