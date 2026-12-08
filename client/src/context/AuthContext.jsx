import { createContext, useCallback, useEffect, useState } from 'react';
import api, {
  getCsrfTokenValue,
  refreshCsrfToken,
  setCsrfToken,
  setUnauthorizedHandler,
} from '../services/api';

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
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    bootstrapAuth();
    return () => setUnauthorizedHandler(null);
  }, [bootstrapAuth]);

  const postWithCsrfRecovery = async (url, body) => {
    if (!getCsrfTokenValue()) {
      await refreshCsrfToken();
    }
    try {
      return await api.post(url, body);
    } catch (err) {
      if (err?.response?.status === 403 && err?.response?.data?.code === 'CSRF_INVALID') {
        await refreshCsrfToken();
        return api.post(url, body);
      }
      throw err;
    }
  };

  const login = async (email, password) => {
    const res = await postWithCsrfRecovery('/auth/login', { email, password });
    setUser(res.data.user);
    setCsrfToken(res.data.csrfToken);
    return res.data.user;
  };

  const register = async (payload) => {
    const res = await postWithCsrfRecovery('/auth/register', payload);
    return res.data.user;
  };

  const logout = async () => {
    try {
      await postWithCsrfRecovery('/auth/logout', {});
    } catch {
      // Clear local session state even if server session already expired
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
