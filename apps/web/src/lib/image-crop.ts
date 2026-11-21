'use client';

/**
 * Centre-crops a photo to `aspect` (width / height), scales it to at most `maxWidth` and
 * encodes WebP at 0.86 like the app (Crop.kt). Returns a File ready for uploadImage().
 */
export async function cropImage(
  file: Blob,
  aspect: number,
  maxWidth: number,
  name = 'photo.webp',
): Promise<File> {
  const bitmap = await createImageBitmap(file);
  let w = bitmap.width;
  let h = w / aspect;
  if (h > bitmap.height) {
    h = bitmap.height;
    w = h * aspect;
  }
  const scale = Math.min(1, maxWidth / w);
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(w * scale);
  canvas.height = Math.round(h * scale);
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot edit this photo');
  ctx.drawImage(
    bitmap,
    (bitmap.width - w) / 2,
    (bitmap.height - h) / 2,
    w,
    h,
    0,
    0,
    canvas.width,
    canvas.height,
  );
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.86));
  if (!blob) throw new Error('Could not prepare the photo');
  return new File([blob], name, { type: 'image/webp' });
}
