import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthError, getAccessToken, ME_CACHE_KEY, readSession, writeSession } from './session';

function installStorage(): Map<string, string> {
  const values = new Map<string, string>();
  vi.stubGlobal('localStorage', {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => values.set(key, value),
    removeItem: (key: string) => values.delete(key),
  });
  return values;
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('session refresh', () => {
  it('preserves session and cached profile on token endpoint network failure', async () => {
    const storage = installStorage();
    writeSession({ accessToken: 'expired', refreshToken: 'refresh', expiresAt: 0 });
    storage.set(ME_CACHE_KEY, '{"id":"cached"}');
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('offline')));

    await expect(getAccessToken()).rejects.toMatchObject({
      isNetworkError: true,
      message: 'Could not refresh your session. Check your connection.',
    });
    expect(readSession()?.refreshToken).toBe('refresh');
    expect(storage.get(ME_CACHE_KEY)).toBe('{"id":"cached"}');
  });

  it('coalesces concurrent refreshes', async () => {
    installStorage();
    writeSession({ accessToken: 'old', refreshToken: 'refresh', expiresAt: Date.now() + 60_000 });
    const fetchMock = vi.fn().mockResolvedValue(
      new Response(JSON.stringify({ access_token: 'new', expires_in: 3600 }), { status: 200 }),
    );
    vi.stubGlobal('fetch', fetchMock);

    const [first, second] = await Promise.all([
      getAccessToken({ forceRefresh: true }),
      getAccessToken({ forceRefresh: true }),
    ]);

    expect([first, second]).toEqual(['new', 'new']);
    expect(fetchMock).toHaveBeenCalledTimes(1);
  });

  it('clears session and cached profile when refresh is rejected', async () => {
    const storage = installStorage();
    writeSession({ accessToken: 'expired', refreshToken: 'invalid', expiresAt: 0 });
    storage.set(ME_CACHE_KEY, '{"id":"cached"}');
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('{}', { status: 400 })));

    await expect(getAccessToken()).rejects.toBeInstanceOf(AuthError);
    expect(readSession()).toBeNull();
    expect(storage.has(ME_CACHE_KEY)).toBe(false);
  });

  it('clears a session without a refresh token when forced to refresh', async () => {
    const storage = installStorage();
    writeSession({ accessToken: 'old', expiresAt: Date.now() + 60_000 });
    storage.set(ME_CACHE_KEY, 'cached');

    await expect(getAccessToken({ forceRefresh: true })).rejects.toBeInstanceOf(AuthError);
    expect(readSession()).toBeNull();
    expect(storage.has(ME_CACHE_KEY)).toBe(false);
  });
});
