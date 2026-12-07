import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import { useLocation, useSearchParams } from 'react-router-dom';
import { api, type Receipt, type ReceiptStatus } from '../api/client';
import { ReceiptCard } from '../components/ReceiptCard';
import { EmptyState, ErrorBanner, Spinner } from '../components/Ui';
import {
  buildArchiveSearchQuery,
  countActiveDrawerFilters,
  filtersFromSearchParams,
  searchParamsFromFilters,
  type ArchiveFilters,
} from '../lib/archiveFilters';

const initialFilters: ArchiveFilters = {
  vendor: '',
  from: '',
  to: '',
  minTotal: '',
  maxTotal: '',
  currency: '',
  status: [],
};
const STATUSES: ReceiptStatus[] = ['processing', 'needs_review', 'confirmed', 'failed'];
const STATUS_LABELS: Record<ReceiptStatus, string> = {
  processing: 'Processing',
  needs_review: 'Needs review',
  confirmed: 'Confirmed',
  failed: 'Failed',
};
const SCROLL_STORAGE_KEY = 'rv.archive.scroll';

function readScrollPositions(): Record<string, number> {
  try {
    const stored: unknown = JSON.parse(sessionStorage.getItem(SCROLL_STORAGE_KEY) ?? '{}');
    return stored && typeof stored === 'object' ? stored as Record<string, number> : {};
  } catch {
    return {};
  }
}

function saveScrollPosition(search: string): void {
  try {
    const positions = readScrollPositions();
    positions[search] = window.scrollY;
    sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(positions));
  } catch {
    // Scroll restoration is an enhancement; private browsing may disable storage.
  }
}

export function ArchiveScreen() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const searchString = searchParams.toString();
  const filters = useMemo(() => filtersFromSearchParams(new URLSearchParams(searchString)), [searchString]);
  const [vendorInput, setVendorInput] = useState(filters.vendor);
  const [draft, setDraft] = useState<ArchiveFilters>(filters);
  const [drawerOpen, setDrawerOpen] = useState(false);
  const [items, setItems] = useState<Receipt[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string>();
  const requestId = useRef(0);
  const completedSearch = useRef<string | undefined>(undefined);
  const vendorDebounce = useRef<number | undefined>(undefined);
  const activeDrawerCount = countActiveDrawerFilters(filters);

  const commitFilters = useCallback((next: ArchiveFilters, replace = false) => {
    setSearchParams(searchParamsFromFilters(next), { replace });
  }, [setSearchParams]);

  const searchPage = useCallback(async (query: ReturnType<typeof buildArchiveSearchQuery> & {}, nextCursor: string | null, append: boolean) => {
    const request = ++requestId.current;
    setLoading(true);
    setError(undefined);
    try {
      const page = await api.search({ ...query, limit: 25, cursor: nextCursor ?? undefined });
      if (request !== requestId.current) return;
      setItems((current) => append ? [...current, ...page.items] : page.items);
      setCursor(page.nextCursor);
    } catch (cause) {
      if (request !== requestId.current) return;
      setError(cause instanceof Error ? cause.message : 'Could not search receipts.');
    } finally {
      if (request === requestId.current) setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (vendorDebounce.current !== undefined) {
      window.clearTimeout(vendorDebounce.current);
      vendorDebounce.current = undefined;
    }
    setVendorInput(filters.vendor);
    setDraft(filters);
    const query = buildArchiveSearchQuery(filters);
    setItems([]);
    setCursor(null);
    if (!query) {
      setError('Enter a 3-letter currency code (e.g. USD).');
      setLoading(false);
      completedSearch.current = location.search;
      return;
    }
    void searchPage(query, null, false).then(() => {
      completedSearch.current = location.search;
    });
  // `searchString` is the canonical URL state; location.search is included for scroll restoration keys.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchString, searchPage]);

  useEffect(() => {
    if (loading || completedSearch.current !== location.search) return;
    try {
      const positions = readScrollPositions();
      const savedY = positions[location.search];
      if (typeof savedY === 'number') {
        window.scrollTo(0, savedY);
        delete positions[location.search];
        sessionStorage.setItem(SCROLL_STORAGE_KEY, JSON.stringify(positions));
      }
    } catch {
      // Ignore unavailable session storage.
    }
  }, [loading, items, location.search]);

  useEffect(() => {
    const onScroll = () => saveScrollPosition(location.search);
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, [location.search]);

  useEffect(() => {
    if (!drawerOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setDrawerOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [drawerOpen]);

  useEffect(() => () => {
    if (vendorDebounce.current !== undefined) window.clearTimeout(vendorDebounce.current);
  }, []);

  const updateDrawer = (patch: Partial<ArchiveFilters>) =>
    setDraft((current) => ({ ...current, ...patch }));

  const submitVendor = (event: FormEvent) => {
    event.preventDefault();
    if (vendorDebounce.current !== undefined) window.clearTimeout(vendorDebounce.current);
    commitFilters({ ...filters, vendor: vendorInput });
  };

  const changeVendor = (value: string) => {
    setVendorInput(value);
    if (vendorDebounce.current !== undefined) window.clearTimeout(vendorDebounce.current);
    vendorDebounce.current = window.setTimeout(() => {
      commitFilters({ ...filters, vendor: value }, true);
    }, 250);
  };

  const applyDrawer = () => {
    if (draft.currency.trim() && !/^[A-Za-z]{3}$/.test(draft.currency.trim())) return;
    commitFilters({ ...draft, currency: draft.currency.trim().toUpperCase() });
    setDrawerOpen(false);
  };

  const clearFilter = (key: keyof ArchiveFilters, status?: ReceiptStatus) => {
    const next = { ...filters, status: [...filters.status] };
    if (key === 'status' && status) next.status = next.status.filter((value) => value !== status);
    else if (key === 'status') next.status = [];
    else if (key === 'vendor') setVendorInput('');
    else next[key] = '';
    commitFilters(next);
  };

  const chips: { key: keyof ArchiveFilters; label: string; status?: ReceiptStatus }[] = [
    ...(filters.vendor ? [{ key: 'vendor' as const, label: `Store: ${filters.vendor}` }] : []),
    ...(filters.from ? [{ key: 'from' as const, label: `From: ${filters.from}` }] : []),
    ...(filters.to ? [{ key: 'to' as const, label: `To: ${filters.to}` }] : []),
    ...(filters.minTotal ? [{ key: 'minTotal' as const, label: `Min: ${filters.minTotal}` }] : []),
    ...(filters.maxTotal ? [{ key: 'maxTotal' as const, label: `Max: ${filters.maxTotal}` }] : []),
    ...(filters.currency ? [{ key: 'currency' as const, label: filters.currency }] : []),
    ...filters.status.map((status) => ({ key: 'status' as const, label: STATUS_LABELS[status], status })),
  ];

  return (
    <div className="screen">
      <header className="screen__header">
        <h1>Archive</h1>
        <p className="muted">Find a receipt by store, date, or amount.</p>
      </header>

      <div className="archive-toolbar">
        <form className="archive-search" onSubmit={submitVendor} role="search">
          <svg className="archive-search__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <circle cx="11" cy="11" r="7" />
            <path d="m20 20-4-4" />
          </svg>
          <input
            className="archive-search__input"
            aria-label="Search by store"
            placeholder="Search stores"
            value={vendorInput}
            onChange={(event) => changeVendor(event.target.value)}
          />
          {vendorInput && (
            <button type="button" className="archive-search__clear" aria-label="Clear store search" onClick={() => {
              if (vendorDebounce.current !== undefined) window.clearTimeout(vendorDebounce.current);
              setVendorInput('');
              commitFilters({ ...filters, vendor: '' });
            }}>×</button>
          )}
        </form>
        <button type="button" className="filter-trigger" onClick={() => {
          setDraft(filters);
          setDrawerOpen(true);
        }}>
          Filters{activeDrawerCount > 0 && <span className="badge">{activeDrawerCount}</span>}
        </button>
      </div>

      {chips.length > 0 && (
        <div className="active-filters" aria-label="Active filters">
          {chips.map((chip) => (
            <span className="active-filter" key={`${chip.key}-${chip.status ?? chip.label}`}>
              <span className="active-filter__text">{chip.label}</span>
              <button
                type="button"
                className="active-filter__remove"
                aria-label={`Remove ${chip.label} filter`}
                onClick={() => clearFilter(chip.key, chip.status)}
              >×</button>
            </span>
          ))}
        </div>
      )}

      {error && <ErrorBanner message={error} />}
      {loading && items.length === 0 ? (
        <Spinner />
      ) : items.length === 0 ? (
        <EmptyState title="No matching receipts">Try a wider date range or a different store.</EmptyState>
      ) : (
        <>
          <div className="result-count">{items.length} shown</div>
          <div className="card-list">
            {items.map((receipt) => (
              <div key={receipt.id} onClick={() => saveScrollPosition(location.search)}>
                <ReceiptCard
                  receipt={receipt}
                  to={`/receipts/${receipt.id}`}
                  linkState={{ returnTo: `${location.pathname}${location.search}` }}
                />
              </div>
            ))}
          </div>
          {cursor && (
            <button
              type="button"
              className="button button--block"
              disabled={loading}
              onClick={() => {
                const query = buildArchiveSearchQuery(filters);
                if (query) void searchPage(query, cursor, true);
              }}
            >
              {loading ? 'Loading…' : 'Load more'}
            </button>
          )}
        </>
      )}

      <div
        className={`filter-drawer${drawerOpen ? ' filter-drawer--open' : ''}`}
        aria-hidden={!drawerOpen}
        inert={!drawerOpen ? true : undefined}
      >
        <button type="button" className="filter-drawer__scrim" aria-label="Close filters" onClick={() => setDrawerOpen(false)} />
        <section className="filter-drawer__panel" role="dialog" aria-modal="true" aria-label="Filter receipts">
          <header className="filter-drawer__header">
            <h2>Filters</h2>
            <button type="button" className="icon-button" aria-label="Close filters" onClick={() => setDrawerOpen(false)}>×</button>
          </header>
          <div className="filter-drawer__body">
            <section className="filter-drawer__section">
              <h3>Status</h3>
              <div className="chip-row">
                {STATUSES.map((status) => {
                  const pressed = draft.status.includes(status);
                  return (
                    <button
                      type="button"
                      className="chip"
                      aria-pressed={pressed}
                      key={status}
                      onClick={() => updateDrawer({
                        status: pressed ? draft.status.filter((value) => value !== status) : [...draft.status, status],
                      })}
                    >{STATUS_LABELS[status]}</button>
                  );
                })}
              </div>
            </section>
            <section className="filter-drawer__section">
              <h3>Date range</h3>
              <div className="filter-drawer__grid">
                <label className="field">
                  <span className="field__label">From</span>
                  <input type="date" value={draft.from} onChange={(event) => updateDrawer({ from: event.target.value })} />
                </label>
                <label className="field">
                  <span className="field__label">To</span>
                  <input type="date" value={draft.to} onChange={(event) => updateDrawer({ to: event.target.value })} />
                </label>
              </div>
            </section>
            <section className="filter-drawer__section">
              <h3>Amount &amp; Currency</h3>
              <div className="filter-drawer__grid">
                <label className="field">
                  <span className="field__label">Min total</span>
                  <input inputMode="decimal" value={draft.minTotal} onChange={(event) => updateDrawer({ minTotal: event.target.value })} />
                </label>
                <label className="field">
                  <span className="field__label">Max total</span>
                  <input inputMode="decimal" value={draft.maxTotal} onChange={(event) => updateDrawer({ maxTotal: event.target.value })} />
                </label>
                <label className={`field${draft.currency.trim() && !/^[A-Za-z]{3}$/.test(draft.currency.trim()) ? ' field--invalid' : ''}`}>
                  <span className="field__label">Currency</span>
                  <input
                    maxLength={3}
                    value={draft.currency}
                    aria-invalid={Boolean(draft.currency.trim() && !/^[A-Za-z]{3}$/.test(draft.currency.trim()))}
                    onChange={(event) => updateDrawer({ currency: event.target.value.toUpperCase() })}
                  />
                  {draft.currency.trim() && !/^[A-Za-z]{3}$/.test(draft.currency.trim()) && (
                    <span className="field__error" role="alert">Enter a 3-letter currency code (e.g. USD)</span>
                  )}
                </label>
              </div>
            </section>
          </div>
          <footer className="filter-drawer__footer">
            <button type="button" className="button" onClick={() => setDraft(initialFilters)}>Reset</button>
            <button type="button" className="button button--primary" onClick={applyDrawer}>Apply</button>
          </footer>
        </section>
      </div>
    </div>
  );
}
