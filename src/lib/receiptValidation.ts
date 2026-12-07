import type { UpdateReceiptRequest } from '../api/client';
import { parseMoneyToCents } from './money';

export interface ReceiptLineItemInput {
  description: string;
  quantity: string;
  unitPrice: string;
  amount: string;
}

export interface ReceiptEditInput {
  vendor: string;
  receiptDate: string;
  subtotal: string;
  tax: string;
  total: string;
  currency: string;
  lineItems: ReceiptLineItemInput[];
}

export interface ReceiptValidationErrors {
  subtotal?: string;
  tax?: string;
  total?: string;
  currency?: string;
  lineItems: Record<number, { quantity?: string; unitPrice?: string; amount?: string }>;
}

export interface ReceiptValidationResult {
  errors: ReceiptValidationErrors;
  payload?: UpdateReceiptRequest;
}

const MONEY_FORMAT = /^-?\s*(?:[$€£¥₩]?\s*)?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?$/;
const AMOUNT_ERROR = 'Enter a valid amount (0 or greater)';
const QUANTITY_ERROR = 'Quantity must be greater than 0';

function parseOptionalMoney(raw: string, currency: string, allowNegative = false): { value: number | null; error?: string } {
  const trimmed = raw.trim();
  if (!trimmed) return { value: null };
  if (!MONEY_FORMAT.test(trimmed)) return { value: null, error: AMOUNT_ERROR };
  const value = parseMoneyToCents(trimmed, currency);
  if (value === null || !Number.isInteger(value) || (!allowNegative && value < 0)) return { value: null, error: AMOUNT_ERROR };
  return { value };
}

export function validateReceiptEdit(input: ReceiptEditInput): ReceiptValidationResult {
  const currency = input.currency.trim().toUpperCase();
  const errors: ReceiptValidationErrors = { lineItems: {} };

  if (!/^[A-Z]{3}$/.test(currency)) {
    errors.currency = 'Enter a 3-letter currency code (e.g. USD)';
  }

  const subtotal = parseOptionalMoney(input.subtotal, currency || 'USD');
  const tax = parseOptionalMoney(input.tax, currency || 'USD');
  const total = parseOptionalMoney(input.total, currency || 'USD', true);
  if (subtotal.error) errors.subtotal = subtotal.error;
  if (tax.error) errors.tax = tax.error;
  if (total.error) errors.total = total.error;

  const lineItems = input.lineItems.map((row, index) => {
    const rowErrors: { quantity?: string; unitPrice?: string; amount?: string } = {};
    const rawQuantity = row.quantity.trim();
    let quantity: number | null = null;
    if (rawQuantity) {
      const parsed = Number(rawQuantity);
      if (!Number.isFinite(parsed) || parsed <= 0 || parsed > 9_999_999) {
        rowErrors.quantity = QUANTITY_ERROR;
      } else {
        quantity = parsed;
      }
    }

    const unitPrice = parseOptionalMoney(row.unitPrice, currency || 'USD');
    const amount = parseOptionalMoney(row.amount, currency || 'USD');
    if (unitPrice.error) rowErrors.unitPrice = unitPrice.error;
    if (amount.error) rowErrors.amount = amount.error;
    if (Object.keys(rowErrors).length) errors.lineItems[index] = rowErrors;

    return {
      description: row.description.trim() || null,
      quantity,
      unitPriceCents: unitPrice.value,
      amountCents: amount.value,
    };
  });

  const valid = !errors.currency && !errors.subtotal && !errors.tax && !errors.total &&
    Object.keys(errors.lineItems).length === 0;
  if (!valid) return { errors };

  return {
    errors,
    payload: {
      vendor: input.vendor.trim() || null,
      receiptDate: input.receiptDate || null,
      subtotalCents: subtotal.value,
      taxCents: tax.value,
      totalCents: total.value,
      currency,
      lineItems,
    },
  };
}
