// Authorization code + PKCE against the Cognito managed login. The hosted UI
// handles email/password, MFA, and Google, so this app never touches a password.
import { authOrigin, config, isConfigured, logoutUri, redirectUri } from './config';
import { pkceChallenge, randomToken } from './pkce';
import { AuthError, clearSession, exchangeCode } from './session';

const STATE_KEY = 'rv.oauth.state';
const VERIFIER_KEY = 'rv.oauth.verifier';
const PROVIDER_KEY = 'rv.oauth.provider';
const SCOPES = 'openid email profile';

export type Provider = 'COGNITO' | 'Google';

/** Redirects to Cognito. Does not return. */
export async function beginSignIn(provider?: Provider): Promise<never> {
  if (!isConfigured) throw new AuthError('The app is not configured. Check .env.local.');
  const verifier = randomToken(48);
  const state = randomToken(24);
  sessionStorage.setItem(STATE_KEY, state);
  sessionStorage.setItem(VERIFIER_KEY, verifier);
  sessionStorage.setItem(PROVIDER_KEY, provider ?? 'COGNITO');

  const url = new URL(`${authOrigin()}/oauth2/authorize`);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('response_type', 'code');
  url.searchParams.set('scope', SCOPES);
  url.searchParams.set('redirect_uri', redirectUri());
  url.searchParams.set('state', state);
  url.searchParams.set('code_challenge', await pkceChallenge(verifier));
  url.searchParams.set('code_challenge_method', 'S256');
  if (provider) url.searchParams.set('identity_provider', provider);
  window.location.assign(url.toString());
  return new Promise(() => undefined);
}

/** Called on /auth/callback; exchanges the code and clears one-time values. */
export async function completeSignIn(): Promise<void> {
  const params = new URLSearchParams(window.location.search);
  const error = params.get('error');
  if (error) {
    throw new AuthError(params.get('error_description') ?? error.replace(/_/g, ' '));
  }

  const code = params.get('code');
  const state = params.get('state');
  const savedState = sessionStorage.getItem(STATE_KEY);
  const verifier = sessionStorage.getItem(VERIFIER_KEY);
  sessionStorage.removeItem(STATE_KEY);
  sessionStorage.removeItem(VERIFIER_KEY);

  if (!code || !state || !savedState || state !== savedState || !verifier) {
    throw new AuthError('Invalid sign-in response. Please try again.');
  }
  await exchangeCode(code, verifier);
  sessionStorage.removeItem(PROVIDER_KEY);
}

export function rememberedProvider(): Provider | undefined {
  const provider = sessionStorage.getItem(PROVIDER_KEY);
  return provider === 'Google' || provider === 'COGNITO' ? provider : undefined;
}

export function isGoogleLinkError(
  error: string | null | undefined,
  description: string | null | undefined,
  attemptedProvider: Provider | undefined,
): boolean {
  const message = `${error ?? ''} ${description ?? ''}`.toLowerCase();
  return (
    /already found|linked|presignup|google/.test(message) ||
    (attemptedProvider === 'Google' && message.includes('invalid_request'))
  );
}

export function googleLinkErrorMessage(): string {
  return 'Your Google account has been linked to your ReceiptVault account. Please sign in with Google once more to continue.';
}

export function beginSignOut(): void {
  clearSession();
  const url = new URL(`${authOrigin()}/logout`);
  url.searchParams.set('client_id', config.clientId);
  url.searchParams.set('logout_uri', logoutUri());
  window.location.assign(url.toString());
}
