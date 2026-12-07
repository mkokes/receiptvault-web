import { useCallback, useEffect, useRef, useState } from 'react';
import { api, type Receipt } from '../api/client';
import { ReceiptCard } from '../components/ReceiptCard';
import { EmptyState, ErrorBanner, Spinner } from '../components/Ui';
import { useQueue } from '../state/QueueContext';
import { isStaleProcessing } from '../lib/review';

export function ReviewScreen() {
  const queue = useQueue();
  const [receipts, setReceipts] = useState<Receipt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const [retryingId, setRetryingId] = useState<string>();
  const loadingRequest = useRef(false);

  const load = useCallback(async () => {
    if (loadingRequest.current) return;
    loadingRequest.current = true;
    setError(undefined);
    try {
      const page = await api.search({
        status: ['processing', 'needs_review', 'failed'],
        limit: 100,
      });
      setReceipts(page.items);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load the review inbox.');
    } finally {
      loadingRequest.current = false;
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load, queue.uploadedIds.length]);

  useEffect(() => {
    if (!receipts.some((receipt) => receipt.status === 'processing')) return;
    const intervalId = window.setInterval(() => void load(), 4000);
    return () => window.clearInterval(intervalId);
  }, [load, receipts]);

  const retry = async (receipt: Receipt) => {
    setError(undefined);
    setRetryingId(receipt.id);
    try {
      // POST /receipts retries extraction on a failed receipt.
      await api.createReceipt({
        id: receipt.id,
        pageCount: receipt.pageCount,
        capturedAt: receipt.capturedAt,
      });
      await load();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry extraction.');
    } finally {
      setRetryingId(undefined);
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
            <ReceiptCard
              key={receipt.id}
              receipt={receipt}
              to={`/review/${receipt.id}`}
              className={
                receipt.status === 'processing'
                  ? isStaleProcessing(receipt)
                    ? 'receipt-card--processing-stale'
                    : 'receipt-card--processing'
                  : receipt.status === 'failed'
                    ? 'receipt-card--failed'
                    : undefined
              }
            >
              {receipt.status === 'processing' && !isStaleProcessing(receipt) && (
                <span className="sync-indicator">
                  <span className="sync-indicator__dot" aria-hidden="true" />
                  Extracting receipt…
                </span>
              )}
              {receipt.status === 'processing' && isStaleProcessing(receipt) && (
                <>
                  <p className="banner banner--warn">Taking longer than usual</p>
                  <button
                    type="button"
                    className="button button--small button--primary"
                    disabled={retryingId === receipt.id}
                    onClick={() => void retry(receipt)}
                  >
                    {retryingId === receipt.id ? 'Retrying…' : 'Retry extraction'}
                  </button>
                </>
              )}
              {receipt.status === 'failed' && (
                <button
                  type="button"
                  className="button button--small button--primary"
                  disabled={retryingId === receipt.id}
                  onClick={() => void retry(receipt)}
                >
                  {retryingId === receipt.id ? 'Retrying…' : 'Retry extraction'}
                </button>
              )}
            </ReceiptCard>
          ))}
        </div>
      )}
    </div>
  );
}
