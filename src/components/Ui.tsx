import { cloneElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import type { ReceiptStatus } from '../api/client';
import { confidenceTier } from '../lib/confidence';

export function Field({
  label,
  hint,
  lowConfidence,
  error,
  badge,
  children,
}: {
  label: string;
  hint?: string;
  lowConfidence?: boolean;
  error?: string;
  badge?: ReactNode;
  children: ReactNode;
}) {
  const invalid = Boolean(error);
  const content = invalid && isValidElement(children)
    ? cloneElement(children as ReactElement<{ 'aria-invalid'?: boolean }>, { 'aria-invalid': true })
    : children;
  return (
    <label className={`field${lowConfidence ? ' field--low' : ''}${invalid ? ' field--invalid' : ''}`}>
      <span className="field__label">
        {label}
        {lowConfidence && <span className="field__flag">check</span>}
        {badge}
      </span>
      {content}
      {hint && <span className="field__hint">{hint}</span>}
      {error && <span className="field__error" role="alert">{error}</span>}
    </label>
  );
}

export function ConfidenceBadge({ score }: { score: number | undefined }) {
  const tier = confidenceTier(score);
  if (!tier || score === undefined) return null;
  const rounded = Math.round(score);
  return (
    <span className={`confidence-indicator confidence-indicator--${tier}`} title={`Textract confidence: ${rounded}%`}>
      <span className="confidence-indicator__dot" aria-hidden="true" />
      {rounded}%
    </span>
  );
}

const STATUS_LABEL: Record<ReceiptStatus, string> = {
  processing: 'Processing',
  needs_review: 'Needs review',
  confirmed: 'Confirmed',
  failed: 'Failed',
};

export function StatusPill({ status }: { status: ReceiptStatus }) {
  return <span className={`pill pill--${status}`}>{STATUS_LABEL[status]}</span>;
}

export function Spinner({ label = 'Loading…' }: { label?: string }) {
  return (
    <div className="state" role="status">
      <span className="spinner" aria-hidden="true" />
      <p>{label}</p>
    </div>
  );
}

export function ErrorBanner({ message, onRetry }: { message: string; onRetry?: () => void }) {
  return (
    <div className="banner banner--error" role="alert">
      <span>{message}</span>
      {onRetry && (
        <button type="button" className="link-button" onClick={onRetry}>
          Retry
        </button>
      )}
    </div>
  );
}

export function EmptyState({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="state state--empty">
      <p className="state__title">{title}</p>
      {children && <p className="state__body">{children}</p>}
    </div>
  );
}
