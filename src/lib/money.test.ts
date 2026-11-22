import { describe, expect, it } from 'vitest';
import { centsToInput, formatMoney, minorUnitDigits, parseMoneyToCents } from './money';

describe('money', () => {
  it('parses common amounts into minor units', () => {
    expect(parseMoneyToCents('12.34')).toBe(1234);
    expect(parseMoneyToCents('$1,234.56', 'USD')).toBe(123456);
    expect(parseMoneyToCents('7', 'USD')).toBe(700);
    expect(parseMoneyToCents('')).toBeNull();
  });

  it('respects currencies with different minor units', () => {
    expect(minorUnitDigits('JPY')).toBe(0);
    expect(parseMoneyToCents('1,200', 'JPY')).toBe(1200);
    expect(centsToInput(123456, 'USD')).toBe('1234.56');
  });

  it('formats an amount with its currency', () => {
    expect(formatMoney(1234, 'USD')).toMatch(/12\.34/);
    expect(formatMoney(null)).toBe('—');
  });
});
