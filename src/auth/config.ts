// Values come from .env.local (dev) or .env.production (written by Terraform
// outputs in the infra repo). They identify resources; none are secrets.
const value = (v: string | undefined) => (v ?? '').trim();

export const config = {
  appUrl: value(import.meta.env.VITE_APP_URL),
  apiUrl: value(import.meta.env.VITE_API_URL).replace(/\/$/, ''),
  region: value(import.meta.env.VITE_AWS_REGION) || 'us-east-1',
  userPoolId: value(import.meta.env.VITE_COGNITO_USER_POOL_ID),
  clientId: value(import.meta.env.VITE_COGNITO_CLIENT_ID),
  cognitoDomain: value(import.meta.env.VITE_COGNITO_DOMAIN),
};

export const isConfigured = Boolean(config.apiUrl && config.clientId && config.cognitoDomain);

export const authOrigin = () => `https://${config.cognitoDomain}`;
export const tokenEndpoint = () => `${authOrigin()}/oauth2/token`;
export const redirectUri = () => `${window.location.origin}/auth/callback`;
export const logoutUri = () => `${window.location.origin}/`;
