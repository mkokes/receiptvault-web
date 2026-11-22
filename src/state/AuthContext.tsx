import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api, type Me } from '../api/client';
import { isConfigured } from '../auth/config';
import { beginSignIn, beginSignOut, type Provider } from '../auth/oauth';
import { AuthError, readSession } from '../auth/session';

type Status = 'loading' | 'signedIn' | 'signedOut';

interface AuthValue {
  status: Status;
  me: Me | null;
  error: string | undefined;
  signIn: (provider?: Provider) => Promise<void>;
  signOut: () => void;
  refreshMe: () => Promise<void>;
}

const AuthContext = createContext<AuthValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>('loading');
  const [me, setMe] = useState<Me | null>(null);
  const [error, setError] = useState<string>();

  const refreshMe = useCallback(async () => {
    setError(undefined);
    if (!isConfigured) {
      setError('The app is not configured. Check .env.local or deploy with write-web-env.sh.');
      setStatus('signedOut');
      return;
    }
    if (!readSession()) {
      setMe(null);
      setStatus('signedOut');
      return;
    }
    try {
      setMe(await api.me());
      setStatus('signedIn');
    } catch (cause) {
      setMe(null);
      setStatus('signedOut');
      setError(
        cause instanceof AuthError
          ? cause.message
          : cause instanceof Error
            ? cause.message
            : 'Could not load your account.',
      );
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const value = useMemo<AuthValue>(
    () => ({
      status,
      me,
      error,
      signIn: async (provider) => beginSignIn(provider),
      signOut: beginSignOut,
      refreshMe,
    }),
    [status, me, error, refreshMe],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be inside AuthProvider');
  return value;
}
