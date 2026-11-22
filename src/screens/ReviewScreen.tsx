import { useCallback, useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type Receipt } from '../api/client';
import { ReceiptCard } from '../components/ReceiptCard';
import { EmptyState, ErrorBanner, Spinner } from '../components/Ui';
import { useQueue } from '../state/QueueContext';

export function ReviewScreen() {
  const navigate = useNavigate();
  const queue = useQueue();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();

  const load = useCallback(async () => {
    setError(undefined);
    try {
      const page = await api.search({ status: ['needs_review', 'failed'], limit: 100 });
      setReceipts(page.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the review inbox.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, queue.uploadedIds.length]);

  const retry = async (receipt: Receipt) => {
    setError(undefined);
    try {
      // POST /receipts retries extraction on a failed receipt.
      await api.createReceipt({
        id: receipt.id,
        pageCount: receipt.pageCount,
        capturedAt: receipt.capturedAt,
      });
      navigate(`/review/${receipt.id}`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry extraction.');
    }
  };

  return (
    <div className="screen">
      <header className="screen__header screen__header--row">
        <div>
          <h1>Review</h1>
          <p className="muted">Check what Textract found, then confirm.</p>
        </div>
        <button type="button" className="button button--small" onClick={() => void load()}>
          Refresh
        </button>
      </header>

      {error && <ErrorBanner message={error} onRetry={() => void load()} />}
      {loading ? (
        <Spinner />
      ) : receipts.length === 0 ? (
        <EmptyState title="All caught up">No receipts need review right now.</EmptyState>
      ) : (
        <div className="card-list">
          {receipts.map((receipt) => (
            <ReceiptCard key={receipt.id} receipt={receipt} to={`/review/${receipt.id}`}>
              {receipt.status === 'failed' && (
                <button type="button" className="button button--small" onClick={() => void retry(receipt)}>
                  Retry extraction
                </button>
              )}
            </ReceiptCard>
          ))}
        </div>
      )}
    </div>
  );
}
