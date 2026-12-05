import type { ReceiptStatus, SearchQuery } from '../api/client';
import { parseMoneyToCents } from './money';

export interface ArchiveFilters {
  vendor: string;
  from: string;
  to: string;
  minTotal: string;
  maxTotal: string;
  currency: string;
  status: ReceiptStatus[];
}

const VALID_STATUSES: readonly ReceiptStatus[] = ['processing', 'needs_review', 'confirmed', 'failed'];

export function filtersFromSearchParams(params: URLSearchParams): ArchiveFilters {
  const requestedStatuses = params.getAll('status').flatMap((value) => value.split(','));
  return {
    vendor: params.get('vendor') ?? '',
    from: params.get('from') ?? '',
    to: params.get('to') ?? '',
    minTotal: params.get('minTotal') ?? '',
    maxTotal: params.get('maxTotal') ?? '',
    currency: params.get('currency') ?? '',
    status: [...new Set(requestedStatuses.filter((status): status is ReceiptStatus =>
      VALID_STATUSES.includes(status as ReceiptStatus),
    ))],
  };
}

export function searchParamsFromFilters(filters: ArchiveFilters): URLSearchParams {
  const params = new URLSearchParams();
  if (filters.vendor) params.set('vendor', filters.vendor);
  if (filters.from) params.set('from', filters.from);
  if (filters.to) params.set('to', filters.to);
  if (filters.minTotal) params.set('minTotal', filters.minTotal);
  if (filters.maxTotal) params.set('maxTotal', filters.maxTotal);
  if (filters.currency) params.set('currency', filters.currency);
  if (filters.status.length) params.set('status', filters.status.join(','));
  return params;
}

export function countActiveDrawerFilters(filters: ArchiveFilters): number {
  return [
    filters.from,
    filters.to,
    filters.minTotal,
    filters.maxTotal,
    filters.currency,
    filters.status.length ? 'status' : '',
  ].filter(Boolean).length;
}

/** Build the API query for Archive filters, or return null for an invalid currency. */
export function buildArchiveSearchQuery(filters: ArchiveFilters): SearchQuery | null {
  const currency = filters.currency.trim().toUpperCase();
  if (currency && !/^[A-Z]{3}$/.test(currency)) return null;

  const amountCurrency = currency || 'USD';
  return {
    vendor: filters.vendor.trim() || undefined,
    from: filters.from || undefined,
    to: filters.to || undefined,
    minTotal: parseMoneyToCents(filters.minTotal, amountCurrency) ?? undefined,
    maxTotal: parseMoneyToCents(filters.maxTotal, amountCurrency) ?? undefined,
    currency: currency || undefined,
    status: filters.status.length ? filters.status : undefined,
  };
}
