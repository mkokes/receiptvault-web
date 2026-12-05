import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import {
  beginSignIn,
  completeSignIn,
  googleLinkErrorMessage,
  isGoogleLinkError,
  rememberedProvider,
} from '../auth/oauth';
import { Spinner } from '../components/Ui';

export function AuthCallbackScreen() {
  const [error, setError] = useState<string>();
  const [googleLinkError, setGoogleLinkError] = useState(false);

  useEffect(() => {
    let active = true;
    completeSignIn()
      .then(() => {
        // Full reload gives the auth provider a clean first read of the session.
        if (active) window.location.replace('/');
      })
      .catch((cause: unknown) => {
        if (active) {
          const params = new URLSearchParams(window.location.search);
          const isLinkError = isGoogleLinkError(
            params.get('error'),
            params.get('error_description'),
            rememberedProvider(),
          );
          setGoogleLinkError(isLinkError);
          setError(isLinkError ? googleLinkErrorMessage() : cause instanceof Error ? cause.message : 'Sign-in failed.');
        }
      });
    return () => {
      active = false;
    };
  }, []);

  if (error) {
    return (
      <div className="center-screen">
        <h1>Couldn't sign you in</h1>
        <p className="muted">{error}</p>
        <button
          className="button button--primary"
          type="button"
          onClick={() => void beginSignIn(googleLinkError ? 'Google' : rememberedProvider())}
        >
          {googleLinkError ? 'Try Google sign-in again' : 'Try again'}
        </button>
        <Link className="button" to="/">
          Back to ReceiptVault
        </Link>
      </div>
    );
  }
  return <Spinner label="Signing you in…" />;
}
