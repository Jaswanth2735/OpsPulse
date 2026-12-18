import { useCallback, useEffect, useMemo, useState } from 'react';
import type { ReactNode } from 'react';
import axios from 'axios';
import {
  api,
  getApiErrorMessage,
  getStoredToken,
  registerUnauthorizedHandler,
  setStoredToken,
} from '../lib/api';
import type { LoginResponse, User } from '../types/api';
import { AuthContext, type AuthContextValue } from './useAuth';

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState<boolean>(() => Boolean(getStoredToken()));
  const [sessionError, setSessionError] = useState<string | null>(null);
  const [sessionCheckId, setSessionCheckId] = useState(0);

  const logout = useCallback(() => {
    setStoredToken(null);
    setUser(null);
    setSessionError(null);
  }, []);

  const retrySession = useCallback(() => {
    setSessionCheckId((prev) => prev + 1);
  }, []);

  useEffect(() => {
    registerUnauthorizedHandler(logout);
    return () => registerUnauthorizedHandler(null);
  }, [logout]);

  useEffect(() => {
    const token = getStoredToken();
    if (!token) {
      setLoading(false);
      setSessionError(null);
      return;
    }

    let cancelled = false;
    setLoading(true);
    setSessionError(null);

    api
      .get<User>('/auth/me')
      .then((res) => {
        if (!cancelled) {
          setUser(res.data);
          setSessionError(null);
        }
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        const status = axios.isAxiosError(err) ? err.response?.status : undefined;
        if (status === 401) {
          setStoredToken(null);
          setUser(null);
          setSessionError(null);
        } else {
          setSessionError(
            getApiErrorMessage(err, 'Unable to verify session with OpsPulse API')
          );
        }
      })
      .finally(() => {
        if (!cancelled) {
          setLoading(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [sessionCheckId]);

  const login = useCallback(async (email: string, password: string): Promise<User> => {
    const res = await api.post<LoginResponse>('/auth/login', { email, password });
    setStoredToken(res.data.token);
    setUser(res.data.user);
    setSessionError(null);
    return res.data.user;
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      sessionError,
      isAuthenticated: Boolean(user),
      login,
      logout,
      retrySession,
    }),
    [user, loading, sessionError, login, logout, retrySession]
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}
