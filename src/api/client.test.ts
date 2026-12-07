import { afterEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from './client';
import { AuthError, readSession, writeSession } from '../auth/session';

function installStorage(): Map<string, string> {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

function activeSession(): void {
  writeSession({ accessToken: 'old', refreshToken: 'refresh', expiresAt: Date.now() + 3_600_000 });
}

function refreshedTokenResponse(): Response {
  return new Response(JSON.stringify({ access_token: 'new', expires_in: 3600 }), { status: 200 });
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('API authentication retry', () => {
  it('refreshes after 401 and retries once with the new token', async () => {
    installStorage();
    activeSession();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(refreshedTokenResponse())
      .mockResolvedValueOnce(new Response(JSON.stringify({ id: 'me' }), { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.me()).resolves.toEqual({ id: 'me' });
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(new Headers(fetchMock.mock.calls[2]?.[1]?.headers).get('Authorization')).toBe('Bearer new');
  });

  it('clears session when refresh is rejected', async () => {
    const storage = installStorage();
    activeSession();
    storage.set('rv.me', '{"id":"cached"}');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 })).mockResolvedValueOnce(
        new Response('{}', { status: 400 }),
      ),
    );

    await expect(api.me()).rejects.toBeInstanceOf(AuthError);
    expect(readSession()).toBeNull();
    expect(storage.has('rv.me')).toBe(false);
  });

  it('clears session when the one retry also returns 401', async () => {
    const storage = installStorage();
    activeSession();
    storage.set('rv.me', '{"id":"cached"}');
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(refreshedTokenResponse())
      .mockResolvedValueOnce(new Response('{}', { status: 401 }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.me()).rejects.toBeInstanceOf(AuthError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(readSession()).toBeNull();
    expect(storage.has('rv.me')).toBe(false);
  });

  it('preserves session when forced refresh fails because of network loss', async () => {
    const storage = installStorage();
    activeSession();
    storage.set('rv.me', '{"id":"cached"}');
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValueOnce(new Response('{}', { status: 401 })).mockRejectedValueOnce(new TypeError('offline')),
    );

    await expect(api.me()).rejects.toMatchObject({ isNetworkError: true });
    expect(readSession()?.refreshToken).toBe('refresh');
    expect(storage.has('rv.me')).toBe(true);
  });

  it('reports a network error if the retried API request loses connectivity', async () => {
    installStorage();
    activeSession();
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(new Response('{}', { status: 401 }))
      .mockResolvedValueOnce(refreshedTokenResponse())
      .mockRejectedValueOnce(new TypeError('offline'));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.me()).rejects.toMatchObject({ status: 0, code: 'network_error' } satisfies Partial<ApiError>);
  });
});
