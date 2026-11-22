import { ErrorBanner } from '../components/Ui';
import { formatDate } from '../lib/money';
import { useAuth } from '../state/AuthContext';
import { useQueue } from '../state/QueueContext';

export function MeScreen() {
  const { me, signOut, error } = useAuth();
  const queue = useQueue();

  return (
    <div className="screen">
      <header className="screen__header">
        <h1>Household</h1>
        <p className="muted">Signed-in member and offline queue.</p>
      </header>

      {error && <ErrorBanner message={error} />}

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
            <div className="card" key={item.id}>
              <strong>Receipt from {formatDate(item.capturedAt)}</strong>
              <p className="muted">{item.pages.length} pages on this phone</p>
              {item.error && <p className="error-text">{item.error}</p>}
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
