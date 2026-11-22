// IndexedDB upload queue. Blobs are stored on the device so capture works with
// no signal; receipt IDs are generated here, making retries idempotent.
import { openDB, type DBSchema, type IDBPDatabase } from 'idb';

export interface QueuedPage {
  blob: Blob;
  sizeBytes: number;
}

export interface QueuedReceipt {
  id: string;
  capturedAt: string;
  pages: QueuedPage[];
  createdAt: number;
  error?: string;
}

interface ReceiptVaultDB extends DBSchema {
  queue: {
    key: string;
    value: QueuedReceipt;
    indexes: { 'by-created': number };
  };
}

let dbPromise: Promise<IDBPDatabase<ReceiptVaultDB>> | undefined;

function db(): Promise<IDBPDatabase<ReceiptVaultDB>> {
  dbPromise ??= openDB<ReceiptVaultDB>('receiptvault', 1, {
    upgrade(database) {
      const store = database.createObjectStore('queue', { keyPath: 'id' });
      store.createIndex('by-created', 'createdAt');
    },
  });
  return dbPromise;
}

export async function enqueue(item: QueuedReceipt): Promise<void> {
  await (await db()).put('queue', item);
}

export async function listQueue(): Promise<QueuedReceipt[]> {
  const items = await (await db()).getAllFromIndex('queue', 'by-created');
  return items.sort((a, b) => a.createdAt - b.createdAt);
}

export async function updateQueued(item: QueuedReceipt): Promise<void> {
  await (await db()).put('queue', item);
}

export async function dequeue(id: string): Promise<void> {
  await (await db()).delete('queue', id);
}

export async function queueCount(): Promise<number> {
  return (await db()).count('queue');
}
