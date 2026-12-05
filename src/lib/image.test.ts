import { afterEach, describe, expect, it, vi } from 'vitest';
import { prepareImages } from './image';

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('prepareImages', () => {
  it('processes images sequentially and preserves their order', async () => {
    const events: string[] = [];
    let bitmapIndex = 0;
    vi.stubGlobal('createImageBitmap', async () => {
      const index = ++bitmapIndex;
      events.push(`bitmap-${index}`);
      return { width: 10, height: 10, close: () => events.push(`close-${index}`) };
    });
    vi.stubGlobal('document', {
      createElement: () => ({
        width: 0,
        height: 0,
        getContext: () => ({ drawImage: () => events.push(`draw-${bitmapIndex}`) }),
        toBlob: (callback: BlobCallback) => {
          events.push(`encode-${bitmapIndex}`);
          callback(new Blob([String(bitmapIndex)]));
        },
      }),
    });

    const results = await prepareImages([new Blob(['one']), new Blob(['two'])]);

    expect(events).toEqual([
      'bitmap-1',
      'draw-1',
      'encode-1',
      'close-1',
      'bitmap-2',
      'draw-2',
      'encode-2',
      'close-2',
    ]);
    expect(results).toHaveLength(2);
    expect(await Promise.all(results.map(({ blob }) => blob.text()))).toEqual(['1', '2']);
  });
});
