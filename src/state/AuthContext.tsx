import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { api, type Me } from '../api/client';
import { isConfigured } from '../auth/config';
import { beginSignIn, beginSignOut, type Provider } from '../auth/oauth';
import { ME_CACHE_KEY, readSession } from '../auth/session';
import { resolveAuthFailure } from './authRecovery';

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
  const meRef = useRef(me);
  meRef.current = me;
  const [error, setError] = useState<string>();

  const refreshMe = useCallback(async () => {
    setError(undefined);
    if (!isConfigured) {
      localStorage.removeItem(ME_CACHE_KEY);
      setMe(null);
      setError('The app is not configured. Check .env.local or deploy with write-web-env.sh.');
      setStatus('signedOut');
      return;
    }
    if (!readSession()) {
      localStorage.removeItem(ME_CACHE_KEY);
      setMe(null);
      setStatus('signedOut');
      return;
    }
    try {
      const profile = await api.me();
      localStorage.setItem(ME_CACHE_KEY, JSON.stringify(profile));
      setMe(profile);
      setStatus('signedIn');
    } catch (cause) {
      const resolution = resolveAuthFailure(cause, readSession() !== null, meRef.current, readCachedMe());
      if (resolution.status === 'signedOut') localStorage.removeItem(ME_CACHE_KEY);
      setMe(resolution.me);
      setStatus(resolution.status);
      setError(resolution.error);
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

function readCachedMe(): Me | null {
  try {
    const raw = localStorage.getItem(ME_CACHE_KEY);
    return raw ? (JSON.parse(raw) as Me) : null;
  } catch {
    return null;
  }
}

export function useAuth(): AuthValue {
  const value = useContext(AuthContext);
  if (!value) throw new Error('useAuth must be inside AuthProvider');
  return value;
}
