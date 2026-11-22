import { useState } from 'react';
import { useAuth } from '../state/AuthContext';
import type { Provider } from '../auth/oauth';

export function SignInScreen() {
  const { signIn, error } = useAuth();
  const [localError, setLocalError] = useState<string>();
  const [busy, setBusy] = useState<Provider | null>(null);

  const start = async (provider: Provider) => {
    setBusy(provider);
    setLocalError(undefined);
    try {
      await signIn(provider);
    } catch (cause) {
      setLocalError(cause instanceof Error ? cause.message : 'Could not start sign-in.');
      setBusy(null);
    }
  };

  return (
    <div className="signin-screen">
      <div className="signin-screen__inner">
        <img src="/icon.svg" alt="" className="signin-screen__icon" />
        <h1>ReceiptVault</h1>
        <p className="muted">Your household's receipts, in one searchable place.</p>
        {(localError ?? error) && (
          <p className="banner banner--error" role="alert">
            {localError ?? error}
          </p>
        )}
        <div className="signin-screen__actions">
          <button
            type="button"
            className="button button--primary"
            disabled={busy !== null}
            onClick={() => void start('Google')}
          >
            {busy === 'Google' ? 'Opening Google…' : 'Sign in with Google'}
          </button>
          <button
            type="button"
            className="button"
            disabled={busy !== null}
            onClick={() => void start('COGNITO')}
          >
            {busy === 'COGNITO' ? 'Opening sign-in…' : 'Sign in with email'}
          </button>
        </div>
        <p className="fine-print">Only members of this household can sign in.</p>
      </div>
    </div>
  );
}
