import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { completeSignIn } from '../auth/oauth';
import { Spinner } from '../components/Ui';

export function AuthCallbackScreen() {
  const [error, setError] = useState<string>();

  useEffect(() => {
    let active = true;
    completeSignIn()
      .then(() => {
        // Full reload gives the auth provider a clean first read of the session.
        if (active) window.location.replace('/');
      })
      .catch((cause: unknown) => {
        if (active) setError(cause instanceof Error ? cause.message : 'Sign-in failed.');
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
        <Link className="button" to="/">
          Back to ReceiptVault
        </Link>
      </div>
    );
  }
  return <Spinner label="Signing you in…" />;
}
