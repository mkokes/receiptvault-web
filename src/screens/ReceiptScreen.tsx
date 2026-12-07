import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent } from 'react';
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom';
import {
  api,
  type ReceiptDetail,
  type UpdateReceiptRequest,
} from '../api/client';
import { ConfidenceBadge, EmptyState, ErrorBanner, Field, Spinner, StatusPill } from '../components/Ui';
import { confidenceLabel, lowConfidenceFields } from '../lib/confidence';
import { centsToInput, formatDate, formatMoney } from '../lib/money';
import { validateReceiptEdit, type ReceiptEditInput, type ReceiptValidationErrors } from '../lib/receiptValidation';

interface LineRow {
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

interface FormState extends ReceiptEditInput {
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

function validReturnTo(value: unknown): value is string {
  return typeof value === 'string' && value.startsWith('/') && !value.startsWith('//') && !value.includes('\\');
}

export function ReceiptScreen({ mode }: { mode: 'review' | 'view' }) {
  const { id = '' } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const [detail, setDetail] = useState<ReceiptDetail | null>(null);
  const [form, setForm] = useState<FormState | null>(null);
  const [editing, setEditing] = useState(mode === 'review');
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const [message, setMessage] = useState<string>();
  const [dismissedDuplicates, setDismissedDuplicates] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [validationAttempted, setValidationAttempted] = useState(false);
  const [photoIndex, setPhotoIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const dragStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const locationState = location.state as { returnTo?: unknown } | null;
  const returnToParam = new URLSearchParams(location.search).get('returnTo');
  const returnTo = validReturnTo(locationState?.returnTo)
    ? locationState.returnTo
    : validReturnTo(returnToParam)
      ? returnToParam
      : mode === 'review' ? '/review' : '/archive';

  const load = useCallback(async (resetForm: boolean) => {
    try {
      const next = await api.getReceipt(id);
      setDetail(next);
      if (resetForm || !form) setForm(toForm(next));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load this receipt.');
    } finally {
      setLoading(false);
    }
  }, [id, form]);

  useEffect(() => {
    setDetail(null);
    setForm(null);
    setLoading(true);
    setError(undefined);
    setMessage(undefined);
    setDismissedDuplicates(false);
    setValidationAttempted(false);
    setEditing(mode === 'review');
    void load(true);
    // Load once on receipt/mode change; load is intentionally omitted because form changes during editing.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, mode]);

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

  useEffect(() => {
    if (!detail?.images.length) return;
    const expiry = Math.min(...detail.images.map((image) => Date.parse(image.expiresAt)));
    const delay = Math.max(5000, expiry - Date.now() - 30_000);
    const timer = window.setTimeout(() => {
      void api.getReceipt(id).then(setDetail).catch(() => undefined);
    }, delay);
    return () => window.clearTimeout(timer);
  }, [detail?.images, id]);

  useEffect(() => {
    if (photoIndex === null) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setPhotoIndex(null);
      else if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') {
        if (!detail || photoIndex === null) return;
        const next = event.key === 'ArrowLeft'
          ? Math.max(0, photoIndex - 1)
          : Math.min(detail.images.length - 1, photoIndex + 1);
        if (next !== photoIndex) {
          setPhotoIndex(next);
          setZoom(1);
          setPan({ x: 0, y: 0 });
        }
      } else if (event.key === '+' || event.key === '=') setZoom(Math.min(4, zoom + 0.5));
      else if (event.key === '-' || event.key === '_') {
        const next = Math.max(1, zoom - 0.5);
        setZoom(next);
        if (next === 1) setPan({ x: 0, y: 0 });
      }
      else if (event.key === '0') {
        setZoom(1);
        setPan({ x: 0, y: 0 });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [photoIndex, detail, zoom]);

  const low = useMemo(() => lowConfidenceFields(detail?.ocrConfidence ?? null), [detail]);
  const validation: ReceiptValidationErrors = useMemo(
    () => form ? validateReceiptEdit(form).errors : { lineItems: {} },
    [form],
  );
  const updateForm = (patch: Partial<FormState>) => {
    setForm((current) => current ? { ...current, ...patch } : current);
    setError(undefined);
  };
  const updateRow = (index: number, patch: Partial<LineRow>) =>
    setForm((current) => current ? {
      ...current,
      lineItems: current.lineItems.map((row, i) => i === index ? { ...row, ...patch } : row),
    } : current);

  const save = async (confirm: boolean) => {
    if (!form) return;
    const result = validateReceiptEdit(form);
    setValidationAttempted(true);
    if (!result.payload) return;
    const body: UpdateReceiptRequest = { ...result.payload };
    if (confirm) body.status = 'confirmed';
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const next = await api.updateReceipt(id, body);
      setDetail(next);
      setForm(toForm(next));
      setValidationAttempted(false);
      if (confirm) {
        setMessage('Confirmed. It is in your archive now.');
        window.setTimeout(() => navigate(returnTo), 700);
      } else {
        setMessage('Changes saved.');
        if (mode === 'view') setEditing(false);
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
      navigate(returnTo);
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
      await api.createReceipt({ id: detail.id, pageCount: detail.pageCount, capturedAt: detail.capturedAt });
      void load(true);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not retry extraction.');
    } finally {
      setRetrying(false);
    }
  };

  const changePhotoPage = (nextIndex: number) => {
    if (!detail || nextIndex < 0 || nextIndex >= detail.images.length) return;
    setPhotoIndex(nextIndex);
    setZoom(1);
    setPan({ x: 0, y: 0 });
  };

  const startPan = (event: PointerEvent<HTMLImageElement>) => {
    if (zoom <= 1) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    dragStart.current = { x: event.clientX, y: event.clientY, panX: pan.x, panY: pan.y };
  };
  const movePan = (event: PointerEvent<HTMLImageElement>) => {
    if (!dragStart.current || zoom <= 1) return;
    setPan({
      x: dragStart.current.panX + event.clientX - dragStart.current.x,
      y: dragStart.current.panY + event.clientY - dragStart.current.y,
    });
  };
  const endPan = () => { dragStart.current = null; };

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
  const activeImage = photoIndex === null ? undefined : detail.images[photoIndex];

  return (
    <div className="screen">
      <header className="screen__header screen__header--row">
        <div>
          <Link to={returnTo} className="back-link">← Back</Link>
          <h1>{detail.vendor || 'Receipt'}</h1>
        </div>
        <StatusPill status={detail.status} />
      </header>

      {error && <ErrorBanner message={error} />}
      {message && <p className="banner banner--success">{message}</p>}

      {detail.status === 'processing' && (
        <div className="banner banner--info">Extracting the receipt… This page updates automatically.</div>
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
          <p>Another receipt has the same store, date, and total:{' '}
            <Link to={`/receipts/${duplicates[0]!.id}`}>view the other receipt</Link>.
          </p>
          {editing && <div className="banner__actions">
            <button type="button" className="link-button" onClick={() => setDismissedDuplicates(true)}>Keep both</button>
            <button type="button" className="link-button link-button--danger" onClick={() => void remove()}>Discard this one</button>
          </div>}
        </div>
      )}

      {detail.images.length > 0 && (
        <section className="photo-thumb-grid" aria-label="Receipt photos">
          {detail.images.map((image, index) => (
            <button type="button" className="photo-thumb" key={`${image.page}-${image.url}`} onClick={() => {
              setPhotoIndex(index);
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}>
              <img src={image.url} alt={`Receipt page ${image.page}`} />
              <span className="photo-thumb__badge">Page {image.page}</span>
            </button>
          ))}
        </section>
      )}

      {!editing ? (
        <>
          <section className="detail-summary">
            <div className="detail-summary__header">
              <div>
                <h2 className="detail-summary__vendor">{detail.vendor || 'Unknown store'}</h2>
                <p className="detail-summary__date">{formatDate(detail.receiptDate ?? detail.capturedAt)}</p>
              </div>
              <StatusPill status={detail.status} />
            </div>
            <dl className="detail-summary__figures">
              <div className="detail-summary__figure">
                <dt className="detail-summary__label">Subtotal</dt>
                <dd className="detail-summary__value">{formatMoney(detail.subtotalCents, detail.currency)}</dd>
              </div>
              <div className="detail-summary__figure">
                <dt className="detail-summary__label">Tax</dt>
                <dd className="detail-summary__value">{formatMoney(detail.taxCents, detail.currency)}</dd>
              </div>
              <div className="detail-summary__figure">
                <dt className="detail-summary__label">Currency</dt>
                <dd className="detail-summary__value">{detail.currency}</dd>
              </div>
              <div className="detail-summary__figure detail-summary__value--total">
                <dt className="detail-summary__label">Total</dt>
                <dd className="detail-summary__value detail-summary__value--total">{formatMoney(detail.totalCents, detail.currency)}</dd>
              </div>
            </dl>
          </section>
          <div className="edit-action-row">
            <button type="button" className="button button--primary" disabled={!canEdit} onClick={() => {
              setForm(toForm(detail));
              setValidationAttempted(false);
              setError(undefined);
              setEditing(true);
            }}>Edit receipt</button>
          </div>
          {detail.lineItems.length > 0 && (
            <section className="form-section">
              <h2>Line items</h2>
              <div className="detail-list">
                {detail.lineItems.map((item, index) => (
                  <div key={index}>
                    <span><strong>{item.description || `Item ${index + 1}`}</strong></span>
                    <span>{item.quantity === null ? '—' : item.quantity} × {formatMoney(item.unitPriceCents, detail.currency)}</span>
                    <span>{formatMoney(item.amountCents, detail.currency)}</span>
                  </div>
                ))}
              </div>
            </section>
          )}
        </>
      ) : (
        <>
          <section className="form-section">
            <h2>Details</h2>
            <div className="form-grid">
              <Field label="Store" lowConfidence={low.has('vendor')} hint={confidenceLabel(detail.ocrConfidence?.vendor)}
                badge={<ConfidenceBadge score={detail.ocrConfidence?.vendor} />}>
                <input value={form.vendor} disabled={!canEdit} onChange={(event) => updateForm({ vendor: event.target.value })} />
              </Field>
              <Field label="Date" lowConfidence={low.has('receiptDate')} hint={confidenceLabel(detail.ocrConfidence?.receiptDate)}
                badge={<ConfidenceBadge score={detail.ocrConfidence?.receiptDate} />}>
                <input type="date" value={form.receiptDate} disabled={!canEdit} onChange={(event) => updateForm({ receiptDate: event.target.value })} />
              </Field>
              <Field label="Subtotal" lowConfidence={low.has('subtotalCents')} badge={<ConfidenceBadge score={detail.ocrConfidence?.subtotalCents} />}
                error={validationAttempted ? validation.subtotal : undefined}>
                <input inputMode="decimal" value={form.subtotal} disabled={!canEdit} onChange={(event) => updateForm({ subtotal: event.target.value })} />
              </Field>
              <Field label="Tax" lowConfidence={low.has('taxCents')} badge={<ConfidenceBadge score={detail.ocrConfidence?.taxCents} />}
                error={validationAttempted ? validation.tax : undefined}>
                <input inputMode="decimal" value={form.tax} disabled={!canEdit} onChange={(event) => updateForm({ tax: event.target.value })} />
              </Field>
              <Field label="Total" lowConfidence={low.has('totalCents')} hint={confidenceLabel(detail.ocrConfidence?.totalCents)}
                badge={<ConfidenceBadge score={detail.ocrConfidence?.totalCents} />}
                error={validationAttempted ? validation.total : undefined}>
                <input inputMode="decimal" value={form.total} disabled={!canEdit} onChange={(event) => updateForm({ total: event.target.value })} />
              </Field>
              <Field label="Currency" lowConfidence={low.has('currency')} badge={<ConfidenceBadge score={detail.ocrConfidence?.currency} />}
                error={validationAttempted ? validation.currency : undefined}>
                <input value={form.currency} maxLength={3} disabled={!canEdit}
                  onChange={(event) => updateForm({ currency: event.target.value.toUpperCase() })} />
              </Field>
            </div>
          </section>

          <section className="form-section">
            <h2>Line items</h2>
            {form.lineItems.length === 0 && <p className="muted">No line items found.</p>}
            {form.lineItems.map((row, index) => {
              const score = detail.ocrConfidence?.lineItems?.[index];
              const rowErrors = validationAttempted ? validation.lineItems[index] : undefined;
              return (
                <div className={`line-row${low.has(`line-${index}`) ? ' line-row--low' : ''}`} key={index}>
                  <input aria-label={`Item ${index + 1} description`} placeholder="Item" value={row.description}
                    disabled={!canEdit} onChange={(event) => updateRow(index, { description: event.target.value })} />
                  <Field label={`Item ${index + 1} quantity`} badge={<ConfidenceBadge score={score} />} error={rowErrors?.quantity}>
                    <input aria-label={`Item ${index + 1} quantity`} placeholder="Qty" inputMode="decimal" value={row.quantity}
                      disabled={!canEdit} onChange={(event) => updateRow(index, { quantity: event.target.value })} />
                  </Field>
                  <Field label={`Item ${index + 1} unit price`} badge={<ConfidenceBadge score={score} />} error={rowErrors?.unitPrice}>
                    <input aria-label={`Item ${index + 1} unit price`} placeholder="Unit" inputMode="decimal" value={row.unitPrice}
                      disabled={!canEdit} onChange={(event) => updateRow(index, { unitPrice: event.target.value })} />
                  </Field>
                  <Field label={`Item ${index + 1} amount`} badge={<ConfidenceBadge score={score} />} error={rowErrors?.amount}>
                    <input aria-label={`Item ${index + 1} amount`} placeholder="Amount" inputMode="decimal" value={row.amount}
                      disabled={!canEdit} onChange={(event) => updateRow(index, { amount: event.target.value })} />
                  </Field>
                  {canEdit && <button type="button" className="link-button link-button--danger"
                    onClick={() => setForm((current) => current && ({
                      ...current, lineItems: current.lineItems.filter((_, itemIndex) => itemIndex !== index),
                    }))}>Remove</button>}
                </div>
              );
            })}
            {canEdit && <button type="button" className="button button--small" onClick={() =>
              setForm((current) => current && ({
                ...current, lineItems: [...current.lineItems, { description: '', quantity: '', unitPrice: '', amount: '' }],
              }))
            }>+ Add line item</button>}
          </section>
        </>
      )}

      <p className="fine-print">
        Captured {formatDate(detail.capturedAt)} · {detail.pageCount} {detail.pageCount === 1 ? 'page' : 'pages'}
      </p>

      {editing && canEdit && (
        <div className="action-bar">
          {mode === 'view' && <button type="button" className="button" disabled={busy} onClick={() => {
            setForm(toForm(detail));
            setValidationAttempted(false);
            setError(undefined);
            setEditing(false);
          }}>Cancel</button>}
          {detail.status !== 'confirmed' && (
            <button type="button" className="button button--primary" disabled={busy} onClick={() => void save(true)}>
              {busy ? 'Saving…' : 'Confirm'}
            </button>
          )}
          <button type="button" className="button" disabled={busy} onClick={() => void save(false)}>
            {busy ? 'Saving…' : 'Save changes'}
          </button>
          <button type="button" className="button button--ghost button--danger" disabled={busy} onClick={() => void remove()}>Delete</button>
        </div>
      )}

      {activeImage && (
        <div className="lightbox-viewer" role="dialog" aria-modal="true" aria-label={`Receipt page ${activeImage.page}`}>
          <div className="lightbox-viewer__toolbar">
            <div className="lightbox-viewer__group">
              <button type="button" className="lightbox-viewer__btn" aria-label="Previous page" disabled={photoIndex === 0}
                onClick={() => changePhotoPage(photoIndex! - 1)}>‹</button>
              <button type="button" className="lightbox-viewer__btn" aria-label="Next page" disabled={photoIndex === detail.images.length - 1}
                onClick={() => changePhotoPage(photoIndex! + 1)}>›</button>
            </div>
            <h2 className="lightbox-viewer__title">{detail.vendor || 'Receipt'} · Page {activeImage.page}</h2>
            <div className="lightbox-viewer__group">
              <button type="button" className="lightbox-viewer__btn" aria-label="Zoom out" disabled={zoom <= 1}
                onClick={() => {
                  const next = Math.max(1, zoom - 0.5);
                  setZoom(next);
                  if (next === 1) setPan({ x: 0, y: 0 });
                }}>−</button>
              <button type="button" className="lightbox-viewer__btn" aria-label="Reset zoom" onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}>{Math.round(zoom * 100)}%</button>
              <button type="button" className="lightbox-viewer__btn" aria-label="Zoom in" disabled={zoom >= 4}
                onClick={() => setZoom(Math.min(4, zoom + 0.5))}>+</button>
              <button type="button" className="lightbox-viewer__btn" aria-label="Close photo viewer" onClick={() => setPhotoIndex(null)}>×</button>
            </div>
          </div>
          <div className="lightbox-viewer__stage">
            <img className="lightbox-viewer__img" src={activeImage.url} alt={`Receipt page ${activeImage.page}`}
              data-zoomed={zoom > 1 ? 'true' : 'false'}
              style={{ transform: `translate(${pan.x}px, ${pan.y}px) scale(${zoom})` }}
              onPointerDown={startPan} onPointerMove={movePan} onPointerUp={endPan} onPointerCancel={endPan} />
          </div>
          <div className="lightbox-viewer__footer">
            <span className="lightbox-viewer__pagination">Page {activeImage.page} of {detail.pageCount}</span>
            <span>{Math.round(zoom * 100)}%</span>
          </div>
          <p className="lightbox-viewer__hint">Use ← → to change page · + / − to zoom · drag to pan · Esc to close</p>
        </div>
      )}
    </div>
  );
}
