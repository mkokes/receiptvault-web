import 'fake-indexeddb/auto';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { api, ApiError } from '../api/client';
import { dequeue, enqueue, listQueue, type QueuedReceipt } from './queue';
import { flushQueue } from './uploader';

function item(id: string, createdAt: number): QueuedReceipt {
  return {
    id,
    capturedAt: new Date(createdAt).toISOString(),
    createdAt,
    pages: [{ blob: new Blob(['jpeg']), sizeBytes: 4 }],
  };
}

function notFound(): Promise<never> {
  return Promise.reject(new ApiError(404, 'not_found', 'not found'));
}

beforeEach(async () => {
  vi.stubGlobal('navigator', { onLine: true });
  for (const queued of await listQueue()) await dequeue(queued.id);
});

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('offline queue draining', () => {
  it('records a permanent 4xx item error and continues with subsequent items', async () => {
    await enqueue(item('first', 1));
    await enqueue(item('second', 2));
    vi.spyOn(api, 'getReceipt').mockImplementation(() => notFound());
    vi.spyOn(api, 'createUploads')
      .mockRejectedValueOnce(new ApiError(422, 'invalid', 'bad page'))
      .mockResolvedValueOnce({ uploads: [{ page: 1, url: 'https://upload.test' }] } as never);
    vi.spyOn(api, 'uploadPage').mockResolvedValue();
    vi.spyOn(api, 'createReceipt').mockResolvedValue({} as never);

    const result = await flushQueue();

    expect(result.failed).toEqual(['first']);
    expect(result.uploaded).toEqual(['second']);
    expect(await listQueue()).toMatchObject([{ id: 'first', error: 'bad page' }]);
  });

  it.each([
    ['network failure', new ApiError(0, 'network_error', 'offline')],
    ['server failure', new ApiError(500, 'server_error', 'unavailable')],
  ])('stops draining after a %s', async (_label, failure) => {
    await enqueue(item('first', 1));
    await enqueue(item('second', 2));
    vi.spyOn(api, 'getReceipt').mockImplementation(() => notFound());
    const createUploads = vi.spyOn(api, 'createUploads').mockRejectedValue(failure);

    const result = await flushQueue();

    expect(result.failed).toEqual(['first']);
    expect(result.uploaded).toEqual([]);
    expect(createUploads).toHaveBeenCalledTimes(1);
    expect((await listQueue()).map(({ id }) => id)).toEqual(['first', 'second']);
  });

  it('recovers 409 idempotently and continues to the next item', async () => {
    await enqueue(item('first', 1));
    await enqueue(item('second', 2));
    const existing = { id: 'first' } as never;
    vi.spyOn(api, 'getReceipt')
      .mockImplementationOnce(() => notFound())
      .mockResolvedValueOnce(existing)
      .mockImplementationOnce(() => notFound());
    vi.spyOn(api, 'createUploads')
      .mockRejectedValueOnce(new ApiError(409, 'conflict', 'already exists'))
      .mockResolvedValueOnce({ uploads: [{ page: 1, url: 'https://upload.test' }] } as never);
    vi.spyOn(api, 'uploadPage').mockResolvedValue();
    vi.spyOn(api, 'createReceipt').mockResolvedValue({} as never);

    const result = await flushQueue();

    expect(result.uploaded).toEqual(['first', 'second']);
    expect(result.failed).toEqual([]);
    expect(await listQueue()).toEqual([]);
  });

  it('returns an empty result without attempting work while offline', async () => {
    await enqueue(item('first', 1));
    vi.stubGlobal('navigator', { onLine: false });
    const getReceipt = vi.spyOn(api, 'getReceipt');

    await expect(flushQueue()).resolves.toEqual({ uploaded: [], failed: [] });
    expect(getReceipt).not.toHaveBeenCalled();
    expect(await listQueue()).toHaveLength(1);
  });
});
