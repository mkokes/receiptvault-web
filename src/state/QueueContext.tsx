import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import { dequeue, listQueue, queueCount, updateQueued, type QueuedReceipt } from '../lib/queue';
import { flushQueue, type FlushResult } from '../lib/uploader';

interface QueueValue {
  count: number;
  items: QueuedReceipt[];
  /** IDs of receipts registered with the API during the latest flush. */
  uploadedIds: string[];
  busy: boolean;
  error: string | undefined;
  refresh: () => Promise<void>;
  flush: () => Promise<FlushResult>;
  removeItem: (id: string) => Promise<void>;
  retryItem: (id: string) => Promise<FlushResult>;
}

const emptyResult: FlushResult = { uploaded: [], failed: [] };
const QueueContext = createContext<QueueValue | null>(null);

export function QueueProvider({ children }: { children: ReactNode }) {
  const [count, setCount] = useState(0);
  const [items, setItems] = useState<QueuedReceipt[]>([]);
  const [uploadedIds, setUploadedIds] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  const running = useRef(false);

  const refresh = useCallback(async () => {
    const [nextCount, nextItems] = await Promise.all([queueCount(), listQueue()]);
    setCount(nextCount);
    setItems(nextItems);
  }, []);

  const flush = useCallback(async (): Promise<FlushResult> => {
    if (running.current || !navigator.onLine) return emptyResult;
    running.current = true;
    setBusy(true);
    setError(undefined);
    try {
      const result = await flushQueue();
      if (result.uploaded.length) setUploadedIds((ids) => [...ids, ...result.uploaded]);
      if (result.failed.length) setError('Some receipts could not be uploaded yet. We will retry.');
      await refresh();
      return result;
    } finally {
      running.current = false;
      setBusy(false);
    }
  }, [refresh]);

  const removeItem = useCallback(async (id: string) => {
    await dequeue(id);
    await refresh();
  }, [refresh]);

  const retryItem = useCallback(async (id: string): Promise<FlushResult> => {
    if (running.current || !navigator.onLine) return emptyResult;
    const item = (await listQueue()).find((queued) => queued.id === id);
    if (!item) {
      await refresh();
      return emptyResult;
    }
    const cleared = { ...item };
    delete cleared.error;
    await updateQueued(cleared);
    return flush();
  }, [flush, refresh]);

  useEffect(() => {
    void refresh();
    const onOnline = () => void flush();
    const onVisible = () => {
      if (document.visibilityState === 'visible') void flush();
    };
    window.addEventListener('online', onOnline);
    document.addEventListener('visibilitychange', onVisible);
    window.addEventListener('focus', onVisible);
    if (navigator.onLine) void flush();
    return () => {
      window.removeEventListener('online', onOnline);
      document.removeEventListener('visibilitychange', onVisible);
      window.removeEventListener('focus', onVisible);
    };
  }, [flush, refresh]);

  const value = useMemo<QueueValue>(
    () => ({ count, items, uploadedIds, busy, error, refresh, flush, removeItem, retryItem }),
    [count, items, uploadedIds, busy, error, refresh, flush, removeItem, retryItem],
  );
  return <QueueContext.Provider value={value}>{children}</QueueContext.Provider>;
}

export function useQueue(): QueueValue {
  const value = useContext(QueueContext);
  if (!value) throw new Error('useQueue must be inside QueueProvider');
  return value;
}
