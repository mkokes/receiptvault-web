import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { api, type Receipt, type SearchQuery } from '../api/client';
import { ReceiptCard } from '../components/ReceiptCard';
import { EmptyState, ErrorBanner, Spinner } from '../components/Ui';
import { parseMoneyToCents } from '../lib/money';

interface Filters {
  vendor: string;
  from: string;
  to: string;
  minTotal: string;
  maxTotal: string;
  currency: string;
}

const initialFilters: Filters = {
  vendor: '',
  from: '',
  to: '',
  minTotal: '',
  maxTotal: '',
  currency: 'USD',
};

export function ArchiveScreen() {
  const [filters, setFilters] = useState<Filters>(initialFilters);
  const [applied, setApplied] = useState<SearchQuery | null>(null);
  const [items, setItems] = useState<Receipt[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const search = useCallback(async (query: SearchQuery, nextCursor: string | null) => {
    setLoading(true);
    setError(undefined);
    try {
      const page = await api.search({ ...query, limit: 25, cursor: nextCursor ?? undefined });
      setItems((current) => (nextCursor ? [...current, ...page.items] : page.items));
      setCursor(page.nextCursor);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not search receipts.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (applied) void search(applied, null);
  }, [applied, search]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const currency = filters.currency.trim().toUpperCase() || 'USD';
    if (!/^[A-Z]{3}$/.test(currency)) {
      setError('Currency must be a three-letter code such as USD.');
      return;
    }
    setApplied({
      vendor: filters.vendor.trim() || undefined,
      from: filters.from || undefined,
      to: filters.to || undefined,
      minTotal: parseMoneyToCents(filters.minTotal, currency) ?? undefined,
      maxTotal: parseMoneyToCents(filters.maxTotal, currency) ?? undefined,
      currency,
    });
  };

  const update = (patch: Partial<Filters>) => setFilters((current) => ({ ...current, ...patch }));

  return (
    <div className="screen">
      <header className="screen__header">
        <h1>Archive</h1>
        <p className="muted">Find a receipt by store, date, or amount.</p>
      </header>

      <form className="card search-form" onSubmit={submit}>
        <label className="field">
          <span className="field__label">Store</span>
          <input
            placeholder="e.g. trader"
            value={filters.vendor}
            onChange={(e) => update({ vendor: e.target.value })}
          />
        </label>
        <div className="form-grid form-grid--two">
          <label className="field">
            <span className="field__label">From</span>
            <input type="date" value={filters.from} onChange={(e) => update({ from: e.target.value })} />
          </label>
          <label className="field">
            <span className="field__label">To</span>
            <input type="date" value={filters.to} onChange={(e) => update({ to: e.target.value })} />
          </label>
          <label className="field">
            <span className="field__label">Min total</span>
            <input inputMode="decimal" placeholder="0.00" value={filters.minTotal} onChange={(e) => update({ minTotal: e.target.value })} />
          </label>
          <label className="field">
            <span className="field__label">Max total</span>
            <input inputMode="decimal" placeholder="0.00" value={filters.maxTotal} onChange={(e) => update({ maxTotal: e.target.value })} />
          </label>
        </div>
        <label className="field field--currency">
          <span className="field__label">Currency</span>
          <input
            maxLength={3}
            value={filters.currency}
            onChange={(e) => update({ currency: e.target.value.toUpperCase() })}
          />
        </label>
        <button type="submit" className="button button--primary button--block" disabled={loading}>
          Search
        </button>
        {applied && (
          <button type="button" className="link-button" onClick={() => { setApplied(null); setItems([]); setFilters(initialFilters); }}>
            Clear filters
          </button>
        )}
      </form>

      {error && <ErrorBanner message={error} />}

      {!applied ? (
        <EmptyState title="Your archive is one search away">Set a filter, or search with none to see everything.</EmptyState>
      ) : loading && items.length === 0 ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="No matching receipts">Try a wider date range or a different store.</EmptyState>
      ) : (
        <>
          <div className="result-count">{items.length} shown</div>
          <div className="card-list">
            {items.map((receipt) => (
              <ReceiptCard key={receipt.id} receipt={receipt} to={`/receipts/${receipt.id}`} />
            ))}
          </div>
          {cursor && (
            <button type="button" className="button button--block" disabled={loading} onClick={() => void search(applied, cursor)}>
              {loading ? 'Loading…' : 'Load more'}
            </button>
          )}
        </>
      )}
    </div>
  );
}
