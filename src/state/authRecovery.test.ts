import { describe, expect, it } from 'vitest';
import { ApiError } from '../api/client';
import { AuthError } from '../auth/session';
import { googleLinkErrorMessage, isGoogleLinkError } from '../auth/oauth';
import { resolveAuthFailure } from './authRecovery';

const cachedProfile = { id: 'cached' } as never;

describe('auth recovery', () => {
  it('keeps the user signed in with cached profile after an offline /me request', () => {
    expect(resolveAuthFailure(new ApiError(0, 'network_error', 'offline'), true, null, cachedProfile)).toEqual({
      status: 'signedIn',
      me: cachedProfile,
      error: undefined,
    });
  });

  it('keeps the user signed in after a network refresh failure', () => {
    const failure = new AuthError('offline', new TypeError('offline'), true);
    expect(resolveAuthFailure(failure, true, null, cachedProfile)).toMatchObject({
      status: 'signedIn',
      me: cachedProfile,
    });
  });

  it('signs out on a non-network auth failure', () => {
    expect(resolveAuthFailure(new AuthError('expired'), false, cachedProfile, cachedProfile)).toMatchObject({
      status: 'signedOut',
      me: null,
      error: 'expired',
    });
  });
});

describe('Google account link error detection', () => {
  it('recognizes Cognito linking messages and invalid_request after Google sign-in', () => {
    expect(isGoogleLinkError('invalid_request', 'Already found an entry', undefined)).toBe(true);
    expect(isGoogleLinkError('invalid_request', 'The request failed', 'Google')).toBe(true);
    expect(isGoogleLinkError('access_denied', 'User cancelled sign in', 'Google')).toBe(false);
    expect(googleLinkErrorMessage()).toContain('sign in with Google once more');
  });
});
