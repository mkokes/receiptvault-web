import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, ApiError } from '../api/client';
import { ErrorBanner } from '../components/Ui';
import { moveItem } from '../lib/capture';
import { prepareImages } from '../lib/image';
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
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const libraryInputRef = useRef<HTMLInputElement>(null);
  const [photos, setPhotos] = useState<Photo[]>([]);
  const [expandedPhotoKey, setExpandedPhotoKey] = useState<string>();
  const photosRef = useRef<Photo[]>([]);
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
      for (const photo of photosRef.current) URL.revokeObjectURL(photo.preview);
      photosRef.current = [];
    },
    [],
  );

  useEffect(() => {
    if (!expandedPhotoKey) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') setExpandedPhotoKey(undefined);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [expandedPhotoKey]);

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
    const remaining = MAX_PAGES - photosRef.current.length;
    const incoming = Array.from(files ?? []).slice(0, Math.max(remaining, 0));
    if (!incoming.length) return;
    setPhotoError(undefined);
    const added = incoming.map((file) => ({
      key: crypto.randomUUID(),
      file,
      preview: URL.createObjectURL(file),
    }));
    photosRef.current = [...photosRef.current, ...added];
    setPhotos(photosRef.current);
    if (navigator.storage?.persist) void navigator.storage.persist();
  };

  const setPhotoError = (value: string | undefined) => {
    setError(value);
    setMessage(undefined);
  };

  const reorderPhotos = (index: number, nextIndex: number) => {
    const reordered = moveItem(photosRef.current, index, nextIndex);
    photosRef.current = reordered;
    setPhotos(reordered);
  };

  const queuePhotos = async () => {
    if (!photos.length) return;
    setBusy(true);
    setError(undefined);
    setMessage(undefined);
    try {
      const prepared = await prepareImages(photos.map((photo) => photo.file));
      const id = crypto.randomUUID();
      const capturedAt = new Date().toISOString();
      await enqueue({
        id,
        capturedAt,
        pages: prepared.map(({ blob, sizeBytes }) => ({ blob, sizeBytes })),
        createdAt: Date.now(),
      });
      for (const photo of photosRef.current) URL.revokeObjectURL(photo.preview);
      photosRef.current = [];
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
        ref={cameraInputRef}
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
      <input
        ref={libraryInputRef}
        type="file"
        accept="image/*"
        multiple
        className="visually-hidden"
        onChange={(event) => {
          addFiles(event.target.files);
          event.target.value = '';
        }}
      />

      {photos.length === 0 ? (
        <div className="capture-controls">
          <button
            type="button"
            className="capture-action-card capture-action-card--primary"
            onClick={() => cameraInputRef.current?.click()}
          >
            <svg className="capture-action-card__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="M4 7h3l1.5-2h7L17 7h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V8a1 1 0 0 1 1-1Z" />
              <circle cx="12" cy="13" r="3.5" />
            </svg>
            <strong>Take photo</strong>
            <span>Opens your camera</span>
          </button>
          <button
            type="button"
            className="capture-action-card"
            onClick={() => libraryInputRef.current?.click()}
          >
            <svg className="capture-action-card__icon" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <rect x="3" y="4" width="18" height="16" rx="2" />
              <circle cx="8.5" cy="9" r="1.5" />
              <path d="m21 15-5-5L5 20" />
            </svg>
            <strong>Choose from library</strong>
            <span>Pick from photos</span>
          </button>
        </div>
      ) : (
        <>
          <div className="photo-strip">
            {photos.map((photo, index) => (
              <div className="photo-strip__item" key={photo.key}>
                <button
                  type="button"
                  className="photo-strip__preview-btn"
                  aria-label={`Preview page ${index + 1}`}
                  onClick={() => setExpandedPhotoKey(photo.key)}
                >
                  <img src={photo.preview} alt="" />
                  <span className="photo-strip__expand-badge" aria-hidden="true">Expand</span>
                </button>
                <span className="photo-strip__page-label">Page {index + 1}</span>
                <div className="photo-strip__reorder-bar">
                  <button
                    type="button"
                    className="photo-strip__icon-btn"
                    aria-label={`Move page ${index + 1} left`}
                    disabled={busy || index === 0}
                    onClick={() => reorderPhotos(index, index - 1)}
                  >
                    ◀
                  </button>
                  <button
                    type="button"
                    className="photo-strip__icon-btn"
                    aria-label={`Move page ${index + 1} right`}
                    disabled={busy || index === photos.length - 1}
                    onClick={() => reorderPhotos(index, index + 1)}
                  >
                    ▶
                  </button>
                </div>
                <button
                  type="button"
                  className="photo-strip__remove-btn"
                  aria-label={`Remove page ${index + 1}`}
                  disabled={busy}
                  onClick={() => {
                    const removed = photosRef.current.find((item) => item.key === photo.key);
                    if (removed) URL.revokeObjectURL(removed.preview);
                    photosRef.current = photosRef.current.filter((item) => item.key !== photo.key);
                    setPhotos(photosRef.current);
                    if (expandedPhotoKey === photo.key) setExpandedPhotoKey(undefined);
                  }}
                >
                  ×
                </button>
              </div>
            ))}
          </div>
          {photos.length < MAX_PAGES && (
            <div className="capture-controls">
              <button type="button" className="button" disabled={busy} onClick={() => cameraInputRef.current?.click()}>
                Take photo
              </button>
              <button type="button" className="button" disabled={busy} onClick={() => libraryInputRef.current?.click()}>
                Choose from library
              </button>
            </div>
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

      {expandedPhotoKey && photos.some((photo) => photo.key === expandedPhotoKey) && (
        <div
          className="lightbox-modal"
          role="dialog"
          aria-modal="true"
          aria-label="Photo preview"
          onClick={(event) => {
            if (event.target === event.currentTarget) setExpandedPhotoKey(undefined);
          }}
        >
          <div className="lightbox-modal__header">
            <span className="lightbox-modal__title">
              Page {photos.findIndex((photo) => photo.key === expandedPhotoKey) + 1} of {photos.length}
            </span>
            <button
              type="button"
              className="lightbox-modal__close"
              aria-label="Close preview"
              onClick={() => setExpandedPhotoKey(undefined)}
            >
              ×
            </button>
          </div>
          <div
            className="lightbox-modal__content"
            onClick={(event) => {
              if (event.target === event.currentTarget) setExpandedPhotoKey(undefined);
            }}
          >
            <img
              className="lightbox-modal__img"
              src={photos.find((photo) => photo.key === expandedPhotoKey)?.preview}
              alt={`Page ${photos.findIndex((photo) => photo.key === expandedPhotoKey) + 1}`}
            />
          </div>
        </div>
      )}

      <p className="fine-print capture-screen__note">
        Photos are resized on your phone and stored locally until they upload. Installing this app
        to your home screen helps iOS keep queued photos safe.
      </p>
    </div>
  );
}
