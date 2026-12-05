import { describe, expect, it } from 'vitest';
import type { ReceiptStatus } from '../api/client';
import {
  buildArchiveSearchQuery,
  countActiveDrawerFilters,
  filtersFromSearchParams,
  searchParamsFromFilters,
} from './archiveFilters';

const blankFilters = {
  vendor: '',
  from: '',
  to: '',
  minTotal: '',
  maxTotal: '',
  currency: '',
  status: [],
};

describe('buildArchiveSearchQuery', () => {
  it('omits blank currency and uses the API default currency for amount filters', () => {
    expect(buildArchiveSearchQuery({ ...blankFilters, minTotal: '1.23' })).toEqual({
      vendor: undefined,
      from: undefined,
      to: undefined,
      minTotal: 123,
      maxTotal: undefined,
      currency: undefined,
      status: undefined,
    });
  });

  it('uses the explicit currency minor units and preserves negative refund totals', () => {
    expect(
      buildArchiveSearchQuery({
        ...blankFilters,
        minTotal: '-12.4',
        maxTotal: '1500.6',
        currency: 'jpy',
      }),
    ).toEqual({
      vendor: undefined,
      from: undefined,
      to: undefined,
      minTotal: -12,
      maxTotal: 1501,
      currency: 'JPY',
      status: undefined,
    });
  });

  it('rejects invalid non-empty currency strings', () => {
    expect(buildArchiveSearchQuery({ ...blankFilters, currency: 'US' })).toBeNull();
    expect(buildArchiveSearchQuery({ ...blankFilters, currency: 'US$' })).toBeNull();
  });
});

describe('archive filter URL helpers', () => {
  it('round-trips all filter values and status parameters', () => {
    const filters = {
      vendor: 'Trader Joe’s',
      from: '2025-01-02',
      to: '2025-02-03',
      minTotal: '1.25',
      maxTotal: '200.00',
      currency: 'USD',
      status: ['confirmed', 'needs_review'] as ReceiptStatus[],
    };
    const encoded = searchParamsFromFilters(filters);
    expect(filtersFromSearchParams(encoded)).toEqual(filters);
    expect(encoded.get('minTotal')).toBe('1.25');
    expect(encoded.get('status')).toBe('confirmed,needs_review');
  });

  it('accepts repeated and comma-separated valid statuses while ignoring invalid values', () => {
    expect(filtersFromSearchParams(new URLSearchParams('status=failed,confirmed&status=unknown')))
      .toMatchObject({ status: ['failed', 'confirmed'] });
  });

  it('counts non-vendor drawer filters, with status counted as one filter', () => {
    expect(countActiveDrawerFilters({
      ...blankFilters,
      from: '2025-01-01',
      currency: 'USD',
      status: ['failed', 'confirmed'],
    })).toBe(3);
  });

  it('preserves empty currency and negative refund amounts in API queries', () => {
    expect(buildArchiveSearchQuery({ ...blankFilters, minTotal: '-2.50' })).toMatchObject({
      minTotal: -250,
      currency: undefined,
    });
  });
});
