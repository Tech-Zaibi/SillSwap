import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { api, getToken, setToken } from '../services/api.js';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(getToken()));
  const [devOtp, setDevOtp] = useState(null);

  const refresh = useCallback(async () => {
    if (!getToken()) {
      setUser(null);
      return null;
    }
    try {
      const data = await api('/auth/me');
      setUser(data.user);
      return data.user;
    } catch {
      setToken(null);
      setUser(null);
      return null;
    }
  }, []);

  useEffect(() => {
    refresh().finally(() => setLoading(false));
  }, [refresh]);

  const login = async (email, password) => {
    const data = await api('/auth/login', { method: 'POST', body: { email, password } });
    setToken(data.token);
    setDevOtp(null);
    setUser(data.user);
    return data.user;
  };

  const register = async (payload) => {
    const data = await api('/auth/register', { method: 'POST', body: payload });
    setToken(data.token);
    setDevOtp(data.devOtp || null);
    setUser(data.user);
    return data;
  };

  const verifyOtp = async (code) => {
    const data = await api('/auth/verify-otp', { method: 'POST', body: { code } });
    setDevOtp(null);
    setUser(data.user);
    return data.user;
  };

  const resendOtp = async () => {
    const data = await api('/auth/resend-otp', { method: 'POST' });
    if (data.devOtp) setDevOtp(data.devOtp);
    return data;
  };

  const logout = () => {
    setToken(null);
    setDevOtp(null);
    setUser(null);
  };

  return (
    <AuthContext.Provider value={{ user, loading, devOtp, refresh, login, register, verifyOtp, resendOtp, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
