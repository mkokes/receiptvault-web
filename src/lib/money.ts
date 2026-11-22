/** Money helpers. The API stores integer minor units (cents) in each receipt's currency. */

export function minorUnitDigits(currency: string): number {
  try {
    return (
      new Intl.NumberFormat('en-US', { style: 'currency', currency }).resolvedOptions()
        .maximumFractionDigits ?? 2
    );
  } catch {
    return 2;
  }
}

/** Accepts "12.34", "1,234.56", or "$12.34" and returns 1234 for USD. */
export function parseMoneyToCents(input: string, currency = 'USD'): number | null {
  const cleaned = input.trim().replace(/[^\d.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.' || cleaned === '-.') return null;
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return null;
  return Math.round(value * 10 ** minorUnitDigits(currency));
}

export function centsToInput(cents: number | null, currency = 'USD'): string {
  if (cents === null || cents === undefined) return '';
  const digits = minorUnitDigits(currency);
  return (cents / 10 ** digits).toFixed(digits);
}

export function formatMoney(cents: number | null, currency = 'USD'): string {
  if (cents === null || cents === undefined) return '—';
  try {
    return new Intl.NumberFormat(undefined, { style: 'currency', currency }).format(
      cents / 10 ** minorUnitDigits(currency),
    );
  } catch {
    return `${centsToInput(cents, currency)} ${currency}`;
  }
}

export function formatDate(value: string | null): string {
  if (!value) return '—';
  const date = new Date(value.length === 10 ? `${value}T00:00:00` : value);
  return Number.isNaN(date.getTime())
    ? value
    : new Intl.DateTimeFormat(undefined, { dateStyle: 'medium' }).format(date);
}
