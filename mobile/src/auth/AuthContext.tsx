// mobile/src/auth/AuthContext.tsx — FR-4.1.1–4.1.5, FR-4.13.2, SI-3.3.7
/** Oturum durumu: jetonlar güvenli depoda; oturum düşerse giriş ekranına dönülür. */
import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

import { onSessionExpired } from '../api/client';
import { authApi } from '../api/endpoints';
import type { TokenResponse } from '../api/types';
import { clearTokens, loadTokens, saveTokens } from './tokenStore';

type Status = 'loading' | 'signedOut' | 'signedIn';

interface AuthValue {
  status: Status;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  markSignedOut: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }): React.JSX.Element {
  const [status, setStatus] = useState<Status>('loading');

  useEffect(() => {
    loadTokens()
      .then((tokens) => setStatus(tokens ? 'signedIn' : 'signedOut'))
      .catch(() => setStatus('signedOut'));
    onSessionExpired(() => setStatus('signedOut'));
    return () => onSessionExpired(null);
  }, []);

  const accept = useCallback(async (response: TokenResponse) => {
    await saveTokens({ accessToken: response.access_token, refreshToken: response.refresh_token });
    setStatus('signedIn');
  }, []);

  const login = useCallback(async (email: string, password: string) => {
    await accept(await authApi.login(email.trim(), password));
  }, [accept]);

  const register = useCallback(async (email: string, password: string) => {
    await accept(await authApi.register(email.trim(), password));
  }, [accept]);

  const markSignedOut = useCallback(async () => {
    await clearTokens();
    setStatus('signedOut');
  }, []);

  const logout = useCallback(async () => {
    const tokens = await loadTokens();
    try {
      if (tokens) {
        await authApi.logout(tokens.refreshToken);
      }
    } finally {
      await markSignedOut();
    }
  }, [markSignedOut]);

  const value = useMemo(
    () => ({ status, login, register, logout, markSignedOut }),
    [status, login, register, logout, markSignedOut],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) {
    throw new Error('useAuth AuthProvider içinde kullanılmalı');
  }
  return value;
}
