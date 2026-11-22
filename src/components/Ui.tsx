import type { ReactNode } from 'react';
import type { ReceiptStatus } from '../api/client';

export function Field({
  label,
  hint,
  lowConfidence,
  children,
}: {
  label: string;
  hint?: string;
  lowConfidence?: boolean;
  children: ReactNode;
}) {
  return (
    <label className={`field${lowConfidence ? ' field--low' : ''}`}>
      <span className="field__label">
        {label}
        {lowConfidence && <span className="field__flag">check</span>}
      </span>
      {children}
      {hint && <span className="field__hint">{hint}</span>}
    </label>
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
