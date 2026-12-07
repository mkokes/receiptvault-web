import { api, ApiError } from '../api/client';
import { AuthError } from '../auth/session';
import { dequeue, listQueue, updateQueued } from './queue';

export interface FlushResult {
  /** Receipt IDs that are now registered with the API. */
  uploaded: string[];
  failed: string[];
}

/** Drains the offline queue. Safe to call repeatedly and from multiple events. */
export async function flushQueue(): Promise<FlushResult> {
  const result: FlushResult = { uploaded: [], failed: [] };
  if (!navigator.onLine) return result;

  for (const item of await listQueue()) {
    try {
      // A previous attempt may have registered the receipt but failed to delete
      // the queue entry. POST /receipts is idempotent, so just check first.
      const existing = await findReceipt(item.id);
      if (existing) {
        await dequeue(item.id);
        result.uploaded.push(item.id);
        continue;
      }

      const uploads = await api.createUploads({
        receiptId: item.id,
        pages: item.pages.map((page, index) => ({ page: index + 1, sizeBytes: page.sizeBytes })),
      });
      const urls = new Map(uploads.uploads.map((upload) => [upload.page, upload.url]));
      for (let index = 0; index < item.pages.length; index++) {
        const url = urls.get(index + 1);
        if (!url) throw new ApiError(0, 'upload_failed', 'Missing upload URL for a page');
        await api.uploadPage(url, item.pages[index]!.blob);
      }
      await api.createReceipt({
        id: item.id,
        pageCount: item.pages.length,
        capturedAt: item.capturedAt,
      });
      await dequeue(item.id);
      result.uploaded.push(item.id);
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        const existing = await findReceipt(item.id);
        if (existing) {
          await dequeue(item.id);
          result.uploaded.push(item.id);
          continue;
        }
      }
      await updateQueued({
        ...item,
        error: error instanceof Error ? error.message : 'Upload failed',
      });
      result.failed.push(item.id);
      if (
        error instanceof ApiError &&
        error.status >= 400 &&
        error.status < 500 &&
        error.status !== 408 &&
        error.status !== 429
      ) {
        continue;
      }
      if (error instanceof AuthError) break;
      break; // try the remaining items on the next online/foreground event
    }
  }
  return result;
}

async function findReceipt(id: string) {
  try {
    return await api.getReceipt(id);
  } catch (error) {
    if (error instanceof ApiError && error.status === 404) return null;
    throw error;
  }
}
