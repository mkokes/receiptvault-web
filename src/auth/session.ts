// Token storage and refresh for the Cognito managed-login authorization code
// flow. Tokens live in localStorage so a page reload (or a returning phone)
// doesn't require a new sign-in; the refresh token is valid for a year.
import { config, tokenEndpoint } from './config';

const SESSION_KEY = 'rv.session';
export const ME_CACHE_KEY = 'rv.me';
const REFRESH_MARGIN_MS = 60_000;

export class AuthError extends Error {
  constructor(
    message: string,
    readonly cause?: unknown,
    readonly isNetworkError = false,
  ) {
    super(message);
    this.name = 'AuthError';
  }
}

export interface Tokens {
  accessToken: string;
  refreshToken?: string;
  idToken?: string;
  /** Unix milliseconds. */
  expiresAt: number;
}

interface TokenResponse {
  access_token: string;
  refresh_token?: string;
  id_token?: string;
  expires_in: number;
}

let refreshing: Promise<string> | undefined;

export function readSession(): Tokens | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<Tokens>;
    return typeof parsed.accessToken === 'string' && typeof parsed.expiresAt === 'number'
      ? (parsed as Tokens)
      : null;
  } catch {
    return null;
  }
}

export function writeSession(tokens: Tokens): void {
  localStorage.setItem(SESSION_KEY, JSON.stringify(tokens));
}

export function clearSession(): void {
  localStorage.removeItem(SESSION_KEY);
  localStorage.removeItem(ME_CACHE_KEY);
}

/** Display claims from the ID token. The API's /me is authoritative for the app. */
export function idClaims(): Record<string, unknown> {
  const token = readSession()?.idToken;
  if (!token) return {};
  try {
    const payload = token.split('.')[1]!;
    return JSON.parse(atob(payload.replace(/-/g, '+').replace(/_/g, '/'))) as Record<string, unknown>;
  } catch {
    return {};
  }
}

export async function getAccessToken(options: { forceRefresh?: boolean } = {}): Promise<string | null> {
  const session = readSession();
  if (!session) return null;
  if (!options.forceRefresh && session.expiresAt - REFRESH_MARGIN_MS > Date.now()) return session.accessToken;
  if (!session.refreshToken) {
    clearSession();
    throw new AuthError('Your session expired. Please sign in again.');
  }

  refreshing ??= refresh(session).finally(() => {
    refreshing = undefined;
  });
  return refreshing;
}

async function refresh(session: Tokens): Promise<string> {
  const body = new URLSearchParams({
    grant_type: 'refresh_token',
    client_id: config.clientId,
    refresh_token: session.refreshToken!,
  });
  let response: Response;
  try {
    response = await fetch(tokenEndpoint(), {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body,
    });
  } catch (cause) {
    throw new AuthError('Could not refresh your session. Check your connection.', cause, true);
  }
  if (!response.ok) {
    clearSession();
    throw new AuthError('Your session expired. Please sign in again.');
  }
  const tokens = (await response.json()) as TokenResponse;
  const next: Tokens = {
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token ?? session.refreshToken,
    idToken: tokens.id_token ?? session.idToken,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  };
  writeSession(next);
  return next.accessToken;
}

export async function exchangeCode(code: string, verifier: string): Promise<void> {
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: config.clientId,
    code,
    redirect_uri: `${window.location.origin}/auth/callback`,
    code_verifier: verifier,
  });
  const response = await fetch(tokenEndpoint(), {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body,
  });
  if (!response.ok) {
    throw new AuthError(`Sign-in failed (${response.status}). Please try again.`);
  }
  const tokens = (await response.json()) as TokenResponse;
  writeSession({
    accessToken: tokens.access_token,
    refreshToken: tokens.refresh_token,
    idToken: tokens.id_token,
    expiresAt: Date.now() + tokens.expires_in * 1000,
  });
}
