import type { OcrConfidence } from '../api/client';

export type ConfidenceTier = 'high' | 'medium' | 'low';

export function confidenceTier(score: number | undefined): ConfidenceTier | undefined {
  if (score === undefined) return undefined;
  if (score >= 90) return 'high';
  if (score >= 80) return 'medium';
  return 'low';
}

/** Textract scores below this get a "check" hint during review. */
export const LOW_CONFIDENCE = 80;

const FIELDS = [
  'vendor',
  'receiptDate',
  'subtotalCents',
  'taxCents',
  'totalCents',
  'currency',
] as const;

/** Field names plus `line-N` keys for low-confidence line items. */
export function lowConfidenceFields(ocr: OcrConfidence, threshold = LOW_CONFIDENCE): Set<string> {
  const result = new Set<string>();
  if (!ocr) return result;
  for (const field of FIELDS) {
    const score = ocr[field];
    if (typeof score === 'number' && score < threshold) result.add(field);
  }
  ocr.lineItems?.forEach((score, index) => {
    if (score < threshold) result.add(`line-${index}`);
  });
  return result;
}

export function confidenceLabel(score: number | undefined): string | undefined {
  if (typeof score !== 'number') return undefined;
  return `Textract confidence: ${Math.round(score)}%`;
}
