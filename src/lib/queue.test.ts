import 'fake-indexeddb/auto';
import { beforeEach, describe, expect, it } from 'vitest';
import { dequeue, enqueue, listQueue, queueCount, updateQueued, type QueuedReceipt } from './queue';

const item = (id: string, createdAt: number, error?: string): QueuedReceipt => ({
  id,
  capturedAt: new Date(createdAt).toISOString(),
  createdAt,
  error,
  pages: [{ blob: new Blob(['jpeg']), sizeBytes: 4 }],
});

describe('offline queue', () => {
  beforeEach(async () => {
    for (const queued of await listQueue()) await dequeue(queued.id);
  });

  it('stores pages, updates errors, and deletes on success', async () => {
    await enqueue(item('a', 2));
    await enqueue(item('b', 1));
    expect(await queueCount()).toBe(2);
    expect((await listQueue()).map((queued) => queued.id)).toEqual(['b', 'a']);

    await updateQueued({ ...item('b', 1), error: 'offline' });
    expect((await listQueue())[0]?.error).toBe('offline');
    expect((await listQueue())[0]?.pages[0]?.blob).toBeInstanceOf(Blob);
    const recovered = { ...(await listQueue())[0]! };
    delete recovered.error;
    await updateQueued(recovered);
    expect((await listQueue())[0]?.error).toBeUndefined();

    await dequeue('a');
    expect(await queueCount()).toBe(1);
    expect((await listQueue())[0]?.id).toBe('b');
  });
});
