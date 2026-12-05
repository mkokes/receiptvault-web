import { ApiError, type Me } from '../api/client';
import { AuthError } from '../auth/session';

export interface AuthFailureResolution {
  status: 'signedIn' | 'signedOut';
  me: Me | null;
  error: string | undefined;
}

export function resolveAuthFailure(
  cause: unknown,
  hasSession: boolean,
  currentMe: Me | null,
  cachedMe: Me | null,
): AuthFailureResolution {
  const isNetworkFailure =
    cause instanceof ApiError && cause.status === 0
      ? true
      : cause instanceof AuthError && cause.isNetworkError;
  if (hasSession && isNetworkFailure) {
    return { status: 'signedIn', me: currentMe ?? cachedMe, error: undefined };
  }

  return {
    status: 'signedOut',
    me: null,
    error:
      cause instanceof AuthError
        ? cause.message
        : cause instanceof Error
          ? cause.message
          : 'Could not load your account.',
  };
}
