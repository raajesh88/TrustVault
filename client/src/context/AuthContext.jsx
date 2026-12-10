import { useCallback, useEffect, useState } from 'react';
import { AuthContext } from './authSessionContext';
import api, {
  getCsrfTokenValue,
  refreshCsrfToken,
  setCsrfToken,
  setUnauthorizedHandler,
} from '../services/api';

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(true);

  const fetchSessionState = useCallback(async () => {
    try {
      const res = await api.get('/auth/session');
      return {
        user: res.data.user || null,
        csrfToken: res.data.csrfToken || '',
      };
    } catch {
      try {
        const res = await api.get('/auth/me');
        return { user: res.data.user, csrfToken: res.data.csrfToken };
      } catch {
        try {
          const csrfToken = await refreshCsrfToken();
          return { user: null, csrfToken };
        } catch {
          return { user: null, csrfToken: '' };
        }
      }
    }
  }, []);

  const bootstrapAuth = useCallback(async () => {
    setLoading(true);
    const next = await fetchSessionState();
    setUser(next.user);
    setCsrfToken(next.csrfToken);
    setLoading(false);
  }, [fetchSessionState]);

  useEffect(() => {
    let active = true;
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    fetchSessionState().then((next) => {
      if (!active) return;
      setUser(next.user);
      setCsrfToken(next.csrfToken);
      setLoading(false);
    });
    return () => {
      active = false;
      setUnauthorizedHandler(null);
    };
  }, [fetchSessionState]);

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
