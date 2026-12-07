import { createContext, useCallback, useEffect, useState } from 'react';
import api, { getCsrfTokenValue, refreshCsrfToken, setCsrfToken } from '../services/api';

export const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const bootstrapAuth = useCallback(async () => {
    setLoading(true);
    try {
      const res = await api.get('/auth/me');
      setUser(res.data.user);
      setCsrfToken(res.data.csrfToken);
    } catch {
      setUser(null);
      try {
        await refreshCsrfToken();
      } catch {
        setCsrfToken('');
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    bootstrapAuth();
  }, [bootstrapAuth]);

  const login = async (email, password) => {
    if (!getCsrfTokenValue()) {
      await refreshCsrfToken();
    }
    const res = await api.post('/auth/login', { email, password });
    setUser(res.data.user);
    setCsrfToken(res.data.csrfToken);
    return res.data.user;
  };

  const register = async (payload) => {
    if (!getCsrfTokenValue()) {
      await refreshCsrfToken();
    }
    const res = await api.post('/auth/register', payload);
    return res.data.user;
  };

  const logout = async () => {
    try {
      await api.post('/auth/logout');
    } finally {
      setUser(null);
      await refreshCsrfToken().catch(() => setCsrfToken(''));
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        loading,
        setUser,
        login,
        register,
        logout,
        refreshAuth: bootstrapAuth,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}
