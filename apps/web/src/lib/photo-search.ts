'use client';

import { api } from './api';
import type { ListingCard } from './types';

/** Centre-crops an image to a 512 px square JPEG (base64, no data: prefix), like the app. */
export async function squareJpeg(file: Blob, size = 512): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const side = Math.min(bitmap.width, bitmap.height);
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Your browser cannot read this photo');
  ctx.drawImage(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, 0, 0, size, size);
  bitmap.close();
  const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/jpeg', 0.85));
  if (!blob) throw new Error('Could not prepare the photo');
  const bytes = new Uint8Array(await blob.arrayBuffer());
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
}

export async function searchByPhoto(file: Blob): Promise<ListingCard[]> {
  const image = await squareJpeg(file);
  const res = await api<{ items: ListingCard[] }>('/search/photo', { method: 'POST', json: { image } });
  return res.items;
}
