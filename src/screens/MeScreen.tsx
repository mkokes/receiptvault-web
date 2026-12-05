import { useEffect, useState } from 'react';
import { ErrorBanner } from '../components/Ui';
import { formatDate } from '../lib/money';
import { useAuth } from '../state/AuthContext';
import { useQueue } from '../state/QueueContext';

export function MeScreen() {
  const { me, signOut, error } = useAuth();
  const queue = useQueue();
  const [online, setOnline] = useState(() => navigator.onLine);
  const [retryingId, setRetryingId] = useState<string>();
  const [confirmDiscardId, setConfirmDiscardId] = useState<string>();
  const [queueActionError, setQueueActionError] = useState<string>();

  useEffect(() => {
    const updateOnline = () => setOnline(navigator.onLine);
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  const retryItem = async (id: string) => {
    setQueueActionError(undefined);
    setRetryingId(id);
    try {
      await queue.retryItem(id);
    } catch (cause) {
      setQueueActionError(cause instanceof Error ? cause.message : 'Could not retry this upload.');
    } finally {
      setRetryingId(undefined);
    }
  };

  const discardItem = async (id: string) => {
    setQueueActionError(undefined);
    try {
      await queue.removeItem(id);
    } catch (cause) {
      setQueueActionError(cause instanceof Error ? cause.message : 'Could not discard this upload.');
    }
  };

  return (
    <div className="screen">
      <header className="screen__header">
        <h1>Household</h1>
        <p className="muted">Signed-in member and offline queue.</p>
      </header>

      {error && <ErrorBanner message={error} />}
      {queueActionError && <ErrorBanner message={queueActionError} />}

      <div className="card detail-list">
        <div>
          <span className="detail-list__label">Signed in as</span>
          <strong>{me?.user.displayName || me?.user.email || '—'}</strong>
        </div>
        <div>
          <span className="detail-list__label">Email</span>
          <span>{me?.user.email}</span>
        </div>
        <div>
          <span className="detail-list__label">Household</span>
          <span>{me?.household.name || '—'}</span>
        </div>
        <div>
          <span className="detail-list__label">Waiting to upload</span>
          <span>{queue.count}</span>
        </div>
      </div>

      {queue.items.length > 0 && (
        <div className="card-list">
          {queue.items.map((item) => (
            <div
              className={`card queue-item-card${item.error ? ' queue-item-card--error' : ''}`}
              key={item.id}
            >
              <div className="queue-item-card__header">
                <strong>Receipt from {formatDate(item.capturedAt)}</strong>
                <span className={`pill ${item.error ? 'pill--failed' : 'pill--processing'}`}>
                  {item.error ? 'Upload failed' : 'Queued'}
                </span>
              </div>
              <p className="muted">{item.pages.length} pages on this phone</p>
              {item.error && <p className="error-text">{item.error}</p>}
              <div className="queue-item-card__actions">
                <button
                  type="button"
                  className="button button--small button--primary"
                  disabled={queue.busy || !online || retryingId === item.id}
                  onClick={() => void retryItem(item.id)}
                >
                  {retryingId === item.id ? 'Retrying…' : 'Retry now'}
                </button>
                {confirmDiscardId === item.id ? (
                  <>
                    <button
                      type="button"
                      className="button button--small button--danger"
                      onClick={() => {
                        setConfirmDiscardId(undefined);
                        void discardItem(item.id);
                      }}
                    >
                      Confirm discard
                    </button>
                    <button
                      type="button"
                      className="button button--small"
                      onClick={() => setConfirmDiscardId(undefined)}
                    >
                      Cancel
                    </button>
                  </>
                ) : (
                  <button
                    type="button"
                    className="button button--small button--ghost"
                    onClick={() => setConfirmDiscardId(item.id)}
                  >
                    Discard
                  </button>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <button type="button" className="button button--block button--ghost" onClick={signOut}>
        Sign out
      </button>
      <p className="fine-print">ReceiptVault · Kept in your own AWS account</p>
    </div>
  );
}
