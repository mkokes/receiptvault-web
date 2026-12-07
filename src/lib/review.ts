import type { Receipt } from '../api/client';

const STALE_PROCESSING_MS = 5 * 60 * 1000;

export function isStaleProcessing(receipt: Receipt, now = Date.now()): boolean {
  if (receipt.status !== 'processing') return false;
  const timestamp = Date.parse(receipt.updatedAt || receipt.createdAt);
  return Number.isFinite(timestamp) && now - timestamp > STALE_PROCESSING_MS;
}
