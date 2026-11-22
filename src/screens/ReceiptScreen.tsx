import { useCallback, useEffect, useMemo, useState } from 'react';
import { Link, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  type ReceiptDetail,
  type UpdateReceiptRequest,
} from '../api/client';
import { EmptyState, ErrorBanner, Field, Spinner, StatusPill } from '../components/Ui';
import { confidenceLabel, lowConfidenceFields } from '../lib/confidence';
import { centsToInput, formatDate, parseMoneyToCents } from '../lib/money';

interface LineRow {
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

interface FormState {
  vendor: string;
  receiptDate: string;
  subtotal: string;
  tax: string;
  total: string;
  currency: string;
  lineItems: LineRow[];
}

function toForm(detail: ReceiptDetail): FormState {
  const currency = detail.currency || 'USD';
  return {
    vendor: detail.vendor ?? '',
    receiptDate: detail.receiptDate ?? '',
    subtotal: centsToInput(detail.subtotalCents, currency),
    tax: centsToInput(detail.taxCents, currency),
    total: centsToInput(detail.totalCents, currency),
    currency,
    lineItems: detail.lineItems.map((item) => ({
      description: item.description ?? '',
      quantity: item.quantity === null ? '' : String(item.quantity),
      unitPrice: centsToInput(item.unitPriceCents, currency),
      amount: centsToInput(item.amountCents, currency),
    })),
  };
}

export function ReceiptScreen({ mode }: { mode: 'review' | 'view' }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const [detail, setDetail] = useState<ReceiptDetail | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [dismissedDuplicates, setDismissedDuplicates] = useState(false);
  const [retrying, setRetrying] = useState(false);

  const load = useCallback(
    async (resetForm: boolean) => {
      try {
        const next = await api.getReceipt(id);
        setDetail(next);
        if (resetForm || !form) setForm(toForm(next));
      } catch (cause) {
        setError(cause instanceof Error ? cause.message : 'Could not load this receipt.');
      } finally {
        setLoading(false);
      }
    },
    [id, form],
  );

  useEffect(() => {
    setDetail(null);
    setForm(null);
    setLoading(true);
    setError(undefined);
    setMessage(undefined);
    setDismissedDuplicates(false);
    void load(true);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  // While processing, poll every couple of seconds as the spec describes.
  useEffect(() => {
    if (detail?.status !== 'processing') return;
    const timer = window.setInterval(async () => {
      try {
        const next = await api.getReceipt(id);
        setDetail(next);
        if (next.status !== 'processing') setForm(toForm(next));
      } catch {
        // A transient error is fine; the next tick will try again.
      }
    }, 2000);
    return () => window.clearInterval(timer);
  }, [detail?.status, id]);

  // Presigned image URLs expire after five minutes; refresh before they do.
  useEffect(() => {
    if (!detail?.images.length) return;
    const expiry = Math.min(...detail.images.map((image) => Date.parse(image.expiresAt)));
    const delay = Math.max(5000, expiry - Date.now() - 30_000);
    const timer = window.setTimeout(() => {
      void api
        .getReceipt(id)
        .then((next) => setDetail(next))
        .catch(() => undefined);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [detail?.images, id]);

  const low = useMemo(() => lowConfidenceFields(detail?.ocrConfidence ?? null), [detail]);

  const updateForm = (patch: Partial<FormState>) => setForm((current) => (current ? { ...current, ...patch } : current));

  const updateRow = (index: number, patch: Partial<LineRow>) =>
    setForm((current) =>
      current
        ? {
            ...current,
            lineItems: current.lineItems.map((row, i) => (i === index ? { ...row, ...patch } : row)),
          }
        : current,
    );

  const buildBody = (confirm: boolean): UpdateReceiptRequest | null => {
    if (!form) return null;
    const currency = form.currency.trim().toUpperCase();
    if (!/^[A-Z]{3}$/.test(currency)) {
      setError('Currency must be a three-letter code such as USD.');
      return null;
    }
    const body: UpdateReceiptRequest = {
      vendor: form.vendor.trim() || null,
      receiptDate: form.receiptDate || null,
      subtotalCents: parseMoneyToCents(form.subtotal, currency),
      taxCents: parseMoneyToCents(form.tax, currency),
      totalCents: parseMoneyToCents(form.total, currency),
      currency,
      lineItems: form.lineItems.map((row) => {
        const quantity = row.quantity.trim() ? Number(row.quantity) : NaN;
        return {
          description: row.description.trim() || null,
          quantity: Number.isFinite(quantity) ? quantity : null,
          unitPriceCents: parseMoneyToCents(row.unitPrice, currency),
          amountCents: parseMoneyToCents(row.amount, currency),
        };
      }),
    };
    if (confirm) body.status = 'confirmed';
    return body;
  };

  const save = async (confirm: boolean) => {
    const body = buildBody(confirm);
    if (!body) return;
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const next = await api.updateReceipt(id, body);
      setDetail(next);
      setForm(toForm(next));
      if (confirm) {
        setMessage('Confirmed. It is in your archive now.');
        window.setTimeout(() => navigate('/review'), 700);
      } else {
        setMessage('Changes saved.');
      }
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not save this receipt.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async () => {
    if (!window.confirm('Delete this receipt and its photos? This cannot be undone.')) return;
    setBusy(true);
    try {
      await api.deleteReceipt(id);
      navigate(mode === 'review' ? '/review' : '/archive');
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not delete this receipt.');
      setBusy(false);
    }
  };

  const retryExtraction = async () => {
    if (!detail) return;
    setRetrying(true);
    setError(undefined);
    try {
      await api.createReceipt({
        id: detail.id,
        pageCount: detail.pageCount,
        capturedAt: detail.capturedAt,
      });
      void load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry extraction.');
    } finally {
      setRetrying(false);
    }
  };

  if (loading) return <Spinner label="Loading receipt…" />;
  if (!detail || !form) {
    return (
      <div className="screen">
        {error && <ErrorBanner message={error} onRetry={() => void load(true)} />}
        {!error && <EmptyState title="Receipt not found" />}
      </div>
    );
  }

  const duplicates = dismissedDuplicates ? [] : detail.possibleDuplicates;
  const canEdit = detail.status !== 'processing';

  return (
    <div className="screen">
      <header className="screen__header screen__header--row">
        <div>
          <Link to={mode === 'review' ? '/review' : '/archive'} className="back-link">
            ← Back
          </Link>
          <h1>{detail.vendor || 'Receipt'}</h1>
        </div>
        <StatusPill status={detail.status} />
      </header>

      {error && <ErrorBanner message={error} />}
      {message && <p className="banner banner--success">{message}</p>}

      {detail.status === 'processing' && (
        <div className="banner banner--info">
          Extracting the receipt… This page updates automatically.
        </div>
      )}
      {detail.status === 'failed' && (
        <div className="banner banner--error">
          <span>Extraction failed. The photo is safe — try again.</span>
          <button type="button" className="link-button" disabled={retrying} onClick={() => void retryExtraction()}>
            {retrying ? 'Retrying…' : 'Retry'}
          </button>
        </div>
      )}

      {duplicates.length > 0 && (
        <div className="banner banner--warn">
          <strong>Possible duplicate</strong>
          <p>
            Another receipt has the same store, date, and total:{' '}
            <Link to={`/receipts/${duplicates[0]!.id}`}>view the other receipt</Link>.
          </p>
          <div className="banner__actions">
            <button type="button" className="link-button" onClick={() => setDismissedDuplicates(true)}>
              Keep both
            </button>
            <button type="button" className="link-button link-button--danger" onClick={() => void remove()}>
              Discard this one
            </button>
          </div>
        </div>
      )}

      <section className="photo-viewer" aria-label="Receipt photos">
        {detail.images.map((image) => (
          <img key={image.url} src={image.url} alt={`Receipt page ${image.page}`} />
        ))}
      </section>

      <section className="form-section">
        <h2>Details</h2>
        <div className="form-grid">
          <Field label="Store" lowConfidence={low.has('vendor')} hint={confidenceLabel(detail.ocrConfidence?.vendor)}>
            <input value={form.vendor} disabled={!canEdit} onChange={(e) => updateForm({ vendor: e.target.value })} />
          </Field>
          <Field label="Date" lowConfidence={low.has('receiptDate')} hint={confidenceLabel(detail.ocrConfidence?.receiptDate)}>
            <input
              type="date"
              value={form.receiptDate}
              disabled={!canEdit}
              onChange={(e) => updateForm({ receiptDate: e.target.value })}
            />
          </Field>
          <Field label="Subtotal" lowConfidence={low.has('subtotalCents')}>
            <input inputMode="decimal" value={form.subtotal} disabled={!canEdit} onChange={(e) => updateForm({ subtotal: e.target.value })} />
          </Field>
          <Field label="Tax" lowConfidence={low.has('taxCents')}>
            <input inputMode="decimal" value={form.tax} disabled={!canEdit} onChange={(e) => updateForm({ tax: e.target.value })} />
          </Field>
          <Field label="Total" lowConfidence={low.has('totalCents')} hint={confidenceLabel(detail.ocrConfidence?.totalCents)}>
            <input inputMode="decimal" value={form.total} disabled={!canEdit} onChange={(e) => updateForm({ total: e.target.value })} />
          </Field>
          <Field label="Currency" lowConfidence={low.has('currency')}>
            <input
              value={form.currency}
              maxLength={3}
              disabled={!canEdit}
              onChange={(e) => updateForm({ currency: e.target.value.toUpperCase() })}
            />
          </Field>
        </div>
      </section>

      <section className="form-section">
        <h2>Line items</h2>
        {form.lineItems.length === 0 && <p className="muted">No line items found.</p>}
        {form.lineItems.map((row, index) => (
          <div className={`line-row${low.has(`line-${index}`) ? ' line-row--low' : ''}`} key={index}>
            <input
              aria-label={`Item ${index + 1} description`}
              placeholder="Item"
              value={row.description}
              disabled={!canEdit}
              onChange={(e) => updateRow(index, { description: e.target.value })}
            />
            <input
              aria-label={`Item ${index + 1} quantity`}
              placeholder="Qty"
              inputMode="decimal"
              value={row.quantity}
              disabled={!canEdit}
              onChange={(e) => updateRow(index, { quantity: e.target.value })}
            />
            <input
              aria-label={`Item ${index + 1} unit price`}
              placeholder="Unit"
              inputMode="decimal"
              value={row.unitPrice}
              disabled={!canEdit}
              onChange={(e) => updateRow(index, { unitPrice: e.target.value })}
            />
            <input
              aria-label={`Item ${index + 1} amount`}
              placeholder="Amount"
              inputMode="decimal"
              value={row.amount}
              disabled={!canEdit}
              onChange={(e) => updateRow(index, { amount: e.target.value })}
            />
            {canEdit && (
              <button
                type="button"
                className="link-button link-button--danger"
                onClick={() => setForm((current) => current && ({
                  ...current,
                  lineItems: current.lineItems.filter((_, i) => i !== index),
                }))}
              >
                Remove
              </button>
            )}
          </div>
        ))}
        {canEdit && (
          <button
            type="button"
            className="button button--small"
            onClick={() =>
              setForm((current) =>
                current && {
                  ...current,
                  lineItems: [...current.lineItems, { description: '', quantity: '', unitPrice: '', amount: '' }],
                },
              )
            }
          >
            + Add line item
          </button>
        )}
      </section>

      <p className="fine-print">
        Captured {formatDate(detail.capturedAt)} · {detail.pageCount} {detail.pageCount === 1 ? 'page' : 'pages'}
      </p>

      {canEdit && (
        <div className="action-bar">
          {detail.status !== 'confirmed' && (
            <button type="button" className="button button--primary" disabled={busy} onClick={() => void save(true)}>
              {busy ? 'Saving…' : 'Confirm'}
            </button>
          )}
          <button type="button" className="button" disabled={busy} onClick={() => void save(false)}>
            Save changes
          </button>
          <button type="button" className="button button--ghost button--danger" disabled={busy} onClick={() => void remove()}>
            Delete
          </button>
        </div>
      )}
    </div>
  );
}
