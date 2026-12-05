import type { ReactNode } from 'react';
import { Link } from 'react-router-dom';
import type { Receipt } from '../api/client';
import { formatDate, formatMoney } from '../lib/money';
import { StatusPill } from './Ui';

export function ReceiptCard({
  receipt,
  to,
  children,
  className,
  linkState,
}: {
  receipt: Receipt;
  to: string;
  children?: ReactNode;
  className?: string;
  linkState?: unknown;
}) {
  return (
    <div className={`card receipt-card${className ? ` ${className}` : ''}`}>
        <Link to={to} state={linkState} className="receipt-card__main">
        <div className="receipt-card__top">
          <strong>{receipt.vendor || 'Unknown store'}</strong>
          <StatusPill status={receipt.status} />
        </div>
        <div className="receipt-card__meta">
          <span>{formatDate(receipt.receiptDate ?? receipt.capturedAt)}</span>
          <span className="receipt-card__total">
            {formatMoney(receipt.totalCents, receipt.currency)}
          </span>
        </div>
        <span className="receipt-card__pages">
          {receipt.pageCount} {receipt.pageCount === 1 ? 'page' : 'pages'}
        </span>
      </Link>
      {children && <div className="receipt-card__actions">{children}</div>}
    </div>
  );
}
