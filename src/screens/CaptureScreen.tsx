import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { ErrorBanner } from '../components/Ui';
import { prepareImage } from '../lib/image';
import { enqueue } from '../lib/queue';
import { useQueue } from '../state/QueueContext';

interface Photo {
  key: string;
  file: File;
  preview: string;
}

const MAX_PAGES = 10;

export function CaptureScreen() {
  const navigate = useNavigate();
  const queue = useQueue();
  const inputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string>();
  const [error, setError] = useState<string>();
  const watchedId = useRef<string | null>(null);
  const handled = useRef(new Set<string>());
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  useEffect(
    () => () => {
      for (const photo of photos) URL.revokeObjectURL(photo.preview);
    },
    [photos],
  );

  const pollAndOpen = useCallback(
    async (id: string) => {
      if (handled.current.has(id)) return;
      handled.current.add(id);
      try {
        for (let attempt = 0; attempt < 30 && mounted.current; attempt++) {
          const receipt = await api.getReceipt(id);
          if (receipt.status !== 'processing') {
            if (!mounted.current) return;
            navigate(receipt.status === 'confirmed' ? `/receipts/${id}` : `/review/${id}`);
            return;
          }
          await new Promise((resolve) => setTimeout(resolve, 2000));
        }
        setMessage('Extraction is taking longer than usual. Find it in Review when it is ready.');
      } catch (cause) {
        if (cause instanceof ApiError && cause.status === 404) return;
        if (mounted.current) setError(cause instanceof Error ? cause.message : 'Could not check status.');
      }
    },
    [navigate],
  );

  useEffect(() => {
    const id = watchedId.current;
    if (id && queue.uploadedIds.includes(id)) void pollAndOpen(id);
  }, [queue.uploadedIds, pollAndOpen]);

  const addFiles = (files: FileList | null) => {
    const incoming = Array.from(files ?? []).slice(0, MAX_PAGES - photos.length);
    if (!incoming.length) return;
    setPhotoError(undefined);
    setPhotos((current) => [
      ...current,
      ...incoming.map((file) => ({
        key: crypto.randomUUID(),
        file,
        preview: URL.createObjectURL(file),
      })),
    ]);
    if (navigator.storage?.persist) void navigator.storage.persist();
  };

  const setPhotoError = (value: string | undefined) => {
    setError(value);
    setMessage(undefined);
  };

  const queuePhotos = async () => {
    if (!photos.length) return;
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const prepared = await Promise.all(photos.map((photo) => prepareImage(photo.file)));
      const id = crypto.randomUUID();
      const capturedAt = new Date().toISOString();
      await enqueue({
        id,
        capturedAt,
        pages: prepared.map(({ blob, sizeBytes }) => ({ blob, sizeBytes })),
        createdAt: Date.now(),
      });
      setPhotos([]);
      await queue.refresh();
      watchedId.current = id;
      setMessage(navigator.onLine ? 'Uploading your receipt…' : 'Saved on this phone. It will upload when you are online.');
      const result = await queue.flush();
      if (result.uploaded.includes(id)) {
        setMessage('Uploaded. Extracting the receipt…');
        await pollAndOpen(id);
      }
    } catch (cause) {
      setPhotoError(cause instanceof Error ? cause.message : 'Could not prepare the photo.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="screen capture-screen">
      <header className="screen__header">
        <h1>Capture</h1>
        <p className="muted">Shoot the whole receipt. Add extra pages for long ones.</p>
      </header>

      {queue.count > 0 && (
        <div className="banner banner--info">
          <span>
            {queue.count} {queue.count === 1 ? 'receipt' : 'receipts'} waiting to upload
          </span>
          {navigator.onLine && !queue.busy && (
            <button type="button" className="link-button" onClick={() => void queue.flush()}>
              Upload now
            </button>
          )}
        </div>
      )}
      {queue.error && <ErrorBanner message={queue.error} onRetry={() => void queue.flush()} />}
      {error && <ErrorBanner message={error} />}
      {message && <p className="banner banner--success">{message}</p>}

      <input
        ref={inputRef}
        type="file"
        accept="image/*"
        capture="environment"
        multiple
        className="visually-hidden"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = '';
        }}
      />

      {photos.length === 0 ? (
        <button type="button" className="capture-button" onClick={() => inputRef.current?.click()}>
          <span className="capture-button__icon" aria-hidden="true">
            ＋
          </span>
          <strong>Take a photo</strong>
          <span className="muted">Opens your camera</span>
        </button>
      ) : (
        <>
          <div className="photo-strip">
            {photos.map((photo, index) => (
              <div className="photo-strip__item" key={photo.key}>
                <img src={photo.preview} alt={`Page ${index + 1}`} />
                <span>Page {index + 1}</span>
                <button
                  type="button"
                  aria-label={`Remove page ${index + 1}`}
                  onClick={() =>
                    setPhotos((current) => {
                      const removed = current.find((p) => p.key === photo.key);
                      if (removed) URL.revokeObjectURL(removed.preview);
                      return current.filter((p) => p.key !== photo.key);
                    })
                  }
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          {photos.length < MAX_PAGES && (
            <button type="button" className="button button--block" onClick={() => inputRef.current?.click()}>
              Add page
            </button>
          )}
          <button
            type="button"
            className="button button--primary button--block"
            disabled={busy}
            onClick={() => void queuePhotos()}
          >
            {busy ? 'Preparing photo…' : 'Queue receipt'}
          </button>
        </>
      )}

      <p className="fine-print capture-screen__note">
        Photos are resized on your phone and stored locally until they upload. Installing this app
        to your home screen helps iOS keep queued photos safe.
      </p>
    </div>
  );
}
