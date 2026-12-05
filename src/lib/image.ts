export interface PreparedImage {
  blob: Blob;
  sizeBytes: number;
}

const MAX_EDGE = 2000;
const MAX_BYTES = 10 * 1024 * 1024; // matches the API's presigned PUT limit

/** Resize/compress on the device so uploads stay small and Textract stays cheap. */
export async function prepareImage(file: Blob): Promise<PreparedImage> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, MAX_EDGE / Math.max(bitmap.width, bitmap.height));
  const width = Math.max(1, Math.round(bitmap.width * scale));
  const height = Math.max(1, Math.round(bitmap.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  try {
    const context = canvas.getContext('2d');
    if (!context) throw new Error('This browser cannot process images.');
    context.drawImage(bitmap, 0, 0, width, height);

    let quality = 0.82;
    let blob: Blob | null = null;
    while (quality >= 0.5) {
      blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', quality));
      if (blob && blob.size <= MAX_BYTES) break;
      quality -= 0.1;
    }
    if (!blob || blob.size > MAX_BYTES) throw new Error('This photo is too large even after compression.');
    return { blob, sizeBytes: blob.size };
  } finally {
    bitmap.close();
    canvas.width = 0;
    canvas.height = 0;
  }
}

export async function prepareImages(files: Blob[]): Promise<PreparedImage[]> {
  const results: PreparedImage[] = [];
  for (const file of files) results.push(await prepareImage(file));
  return results;
}
