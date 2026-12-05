import { describe, expect, it } from 'vitest';
import type { Receipt } from '../api/client';
import { isStaleProcessing } from './review';

const receipt = (overrides: Partial<Receipt> = {}): Receipt => ({
  id: 'receipt-id',
  status: 'processing',
  pageCount: 1,
  vendor: null,
  receiptDate: null,
  subtotalCents: null,
  taxCents: null,
  totalCents: null,
  currency: 'USD',
  uploadedBy: 'user-id',
  capturedAt: '2026-01-01T00:00:00.000Z',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: '2026-01-01T00:00:00.000Z',
  ...overrides,
});

describe('isStaleProcessing', () => {
  it('uses the five-minute threshold and updatedAt when available', () => {
    const now = Date.parse('2026-01-01T00:10:00.000Z');
    expect(isStaleProcessing(receipt({ updatedAt: '2026-01-01T00:05:00.000Z' }), now)).toBe(false);
    expect(isStaleProcessing(receipt({ updatedAt: '2026-01-01T00:04:59.999Z' }), now)).toBe(true);
  });

  it('falls back to createdAt and only applies to processing receipts', () => {
    const now = Date.parse('2026-01-01T00:10:00.000Z');
    expect(isStaleProcessing(receipt({ updatedAt: '', createdAt: '2026-01-01T00:00:00.000Z' }), now)).toBe(true);
    expect(isStaleProcessing(receipt({ status: 'failed' }), now)).toBe(false);
  });
});
