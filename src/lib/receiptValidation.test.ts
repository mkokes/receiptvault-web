import { describe, expect, it } from 'vitest';
import { confidenceTier } from './confidence';
import { validateReceiptEdit, type ReceiptEditInput } from './receiptValidation';

const blankInput: ReceiptEditInput = {
  vendor: '',
  receiptDate: '',
  subtotal: '',
  tax: '',
  total: '',
  currency: 'USD',
  lineItems: [],
};

describe('validateReceiptEdit', () => {
  it('accepts empty optional money values and maps them to null', () => {
    const result = validateReceiptEdit(blankInput);
    expect(result.errors).toEqual({ lineItems: {} });
    expect(result.payload?.subtotalCents).toBeNull();
    expect(result.payload?.taxCents).toBeNull();
    expect(result.payload?.totalCents).toBeNull();
  });

  it('rejects negative values and text that parseMoneyToCents could otherwise partially parse', () => {
    for (const subtotal of ['-1.00', '12.3.4', '12abc', '$12x']) {
      const result = validateReceiptEdit({ ...blankInput, subtotal });
      expect(result.errors.subtotal).toBe('Enter a valid amount (0 or greater)');
      expect(result.payload).toBeUndefined();
    }
  });

  it('validates optional quantities as positive and bounded', () => {
    const invalid = validateReceiptEdit({
      ...blankInput,
      lineItems: [{ description: 'Tea', quantity: '0', unitPrice: '', amount: '' }],
    });
    expect(invalid.errors.lineItems[0]?.quantity).toBe('Quantity must be greater than 0');

    const valid = validateReceiptEdit({
      ...blankInput,
      lineItems: [{ description: 'Tea', quantity: '1.5', unitPrice: '', amount: '' }],
    });
    expect(valid.payload?.lineItems?.[0]?.quantity).toBe(1.5);
  });

  it('requires a three-letter currency code', () => {
    const result = validateReceiptEdit({ ...blankInput, currency: 'US' });
    expect(result.errors.currency).toBe('Enter a 3-letter currency code (e.g. USD)');
    expect(result.payload).toBeUndefined();
  });
});

describe('confidenceTier', () => {
  it('classifies high, medium, low, and missing scores', () => {
    expect(confidenceTier(90)).toBe('high');
    expect(confidenceTier(80)).toBe('medium');
    expect(confidenceTier(89)).toBe('medium');
    expect(confidenceTier(79)).toBe('low');
    expect(confidenceTier(undefined)).toBeUndefined();
  });
});
