// admin/src/auth/AuthContext.tsx — FR-4.1.4, FR-4.13.4, NFR-5.3.5, CI-3.4.7
/**
 * Oturum durumu yalnızca bellekte (React bağlamı) tutulur; sayfa yenilenince yeniden giriş
 * istenir. Yalnızca SISTEM_YONETICISI rolü panele girebilir (NFR-5.3.5).
 */
import { createContext, useCallback, useContext, useMemo, useRef, useState } from 'react';
import type { ReactNode } from 'react';

import { ApiClient, ApiError } from '../api/client';
import type { Tokens, TokenStore } from '../api/client';
import type { UserOut } from '../api/types';
import { t } from '../i18n';

interface AuthValue {
  user: UserOut | null;
  api: ApiClient;
  sessionExpired: boolean;
  login(email: string, password: string): Promise<void>;
  logout(): Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children, fetcher }: { children: ReactNode; fetcher?: typeof fetch }) {
  const tokensRef = useRef<Tokens | null>(null);
  const [user, setUser] = useState<UserOut | null>(null);
  const [sessionExpired, setSessionExpired] = useState(false);

  const api = useMemo(() => {
    const store: TokenStore = {
      get: () => tokensRef.current,
      set: (tokens) => {
        tokensRef.current = tokens;
      },
      clear: () => {
        tokensRef.current = null;
      },
    };
    return new ApiClient(
      store,
      () => {
        setUser(null);
        setSessionExpired(true);
      },
      fetcher,
    );
  }, [fetcher]);

  const login = useCallback(
    async (email: string, password: string) => {
      const data = await api.login(email, password);
      if (data.user.role !== 'SISTEM_YONETICISI') {
        throw new ApiError(403, 'ADMIN_ONLY', t('login.admin_only'), null, {});
      }
      tokensRef.current = { access: data.access_token, refresh: data.refresh_token };
      setSessionExpired(false);
      setUser(data.user);
    },
    [api],
  );

  const logout = useCallback(async () => {
    await api.logout();
    setUser(null);
  }, [api]);

  const value = useMemo(
    () => ({ user, api, sessionExpired, login, logout }),
    [user, api, sessionExpired, login, logout],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
