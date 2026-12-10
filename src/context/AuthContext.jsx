import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import * as auth from '../services/authService.js';
import { subscribeNotifications } from '../services/notificationService.js';
import { useToast } from './ToastContext.jsx';

const AuthContext = createContext(null);

// Holds "who is logged in" for the whole app.
export function AuthProvider({ children }) {
  const toast = useToast();
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => Boolean(auth.getToken()));
  const [tick, setTick] = useState(0); // changes after each action so the navbar re-reads balance + notifications
  const [devVerificationCode, setDevVerificationCode] = useState(null);

  // Re-read the user from the API (balances may have changed).
  const refresh = useCallback(async () => {
    const current = await auth.getCurrentUser();
    setUser(current);
    setTick((t) => t + 1);
  }, []);

  useEffect(() => {
    let active = true;
    if (!auth.getToken()) {
      setLoading(false);
      return () => { active = false; };
    }
    auth.getCurrentUser()
      .then((current) => {
        if (active) setUser(current);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!user) return undefined;
    return subscribeNotifications({
      onNotification: (notification) => {
        if (notification?.text) toast?.(notification.text, 'info');
        setTick((t) => t + 1);
      },
      onTaskMessage: () => {
        setTick((t) => t + 1);
      },
    });
  }, [user?.id, toast]);

  const login = async (email, password) => {
    const u = await auth.login(email, password);
    setDevVerificationCode(null);
    setUser(u);
    setTick((t) => t + 1);
    return u;
  };
  const register = async (data) => {
    const u = await auth.register(data);
    setDevVerificationCode(u.devVerificationCode || null);
    setUser(u);
    setTick((t) => t + 1);
    return u;
  };
  const verifyEmail = async (code) => {
    const u = await auth.verifyEmail(code);
    setDevVerificationCode(null);
    setUser(u);
    setTick((t) => t + 1);
    return u;
  };
  const resendVerification = async () => {
    const res = await auth.resendVerification();
    if (res.devVerificationCode) setDevVerificationCode(res.devVerificationCode);
    return res;
  };
  const loginAs = async (id) => {
    const u = await auth.loginAs(id);
    setDevVerificationCode(null);
    setUser(u);
    setTick((t) => t + 1);
    return u;
  };
  const logout = () => {
    auth.logout();
    setDevVerificationCode(null);
    setUser(null);
    setTick((t) => t + 1);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        tick,
        devVerificationCode,
        refresh,
        login,
        register,
        verifyEmail,
        resendVerification,
        loginAs,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export const useAuth = () => useContext(AuthContext);
