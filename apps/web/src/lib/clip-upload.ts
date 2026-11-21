'use client';

import { api } from './api';

/** Same rules the API enforces (video-rules.ts), checked in the browser before uploading. */
export const CLIP_RULES = { maxBytes: 60 * 1024 * 1024, minShortSide: 540 } as const;

export interface ClipCheck {
  durationSec: number;
  width: number;
  height: number;
}

/** Reads duration and size from the file; rejects what the server would refuse, with fix-it copy. */
export async function checkClip(file: File, minSec = 8, maxSec = 30): Promise<ClipCheck> {
  if (!['video/mp4', 'video/quicktime'].includes(file.type))
    throw new Error('Use an MP4 or MOV video (H.264 or HEVC).');
  if (file.size > CLIP_RULES.maxBytes)
    throw new Error('That video is over 60 MB. Trim it or record at 1080p.');
  const meta = await new Promise<ClipCheck>((resolve, reject) => {
    const v = document.createElement('video');
    v.preload = 'metadata';
    v.muted = true;
    v.onloadedmetadata = () => {
      URL.revokeObjectURL(v.src);
      resolve({ durationSec: v.duration, width: v.videoWidth, height: v.videoHeight });
    };
    v.onerror = () => reject(new Error('This browser can’t read that video. Try an MP4 file.'));
    v.src = URL.createObjectURL(file);
  });
  if (meta.width && meta.height && meta.width > meta.height)
    throw new Error('Film it upright (portrait). Landscape clips are refused.');
  if (meta.width && Math.min(meta.width, meta.height) < CLIP_RULES.minShortSide)
    throw new Error('The video is too small. Record at 720p or higher.');
  if (meta.durationSec < minSec - 0.05) throw new Error(`Make it at least ${minSec} seconds long.`);
  if (meta.durationSec > maxSec + 0.5) throw new Error(`Keep it under ${maxSec} seconds.`);
  return meta;
}

export async function sha256Hex(file: Blob): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', await file.arrayBuffer());
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

async function withRetry<T>(fn: () => Promise<T>, tries = 4): Promise<T> {
  let last: unknown;
  for (let i = 0; i < tries; i++) {
    try {
      return await fn();
    } catch (e) {
      last = e;
      await new Promise((r) => setTimeout(r, 800 * 2 ** i));
    }
  }
  throw last;
}

/** PUT with upload progress (fetch has no upload progress). */
function put(url: string, body: Blob, headers: Record<string, string>, onProgress: (loaded: number) => void) {
  return new Promise<void>((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open('PUT', url);
    for (const [k, v] of Object.entries(headers)) xhr.setRequestHeader(k, v);
    xhr.upload.onprogress = (e) => onProgress(e.loaded);
    xhr.onload = () => (xhr.status < 300 ? resolve() : reject(new Error(`Upload failed (${xhr.status})`)));
    xhr.onerror = () => reject(new Error('Network error while uploading'));
    xhr.send(body);
  });
}

/**
 * Uploads a listing clip: duplicate check by SHA-256, then resumable multipart (5 MiB parts,
 * retries, resumes parts already stored) or a single PUT where storage has no multipart.
 * Returns the media asset id for the listing.
 */
export async function uploadClip(
  file: File,
  onProgress: (fraction: number) => void,
  signal?: AbortSignal,
): Promise<string> {
  const sha256 = await sha256Hex(file);
  const contentType = file.type === 'video/quicktime' ? 'video/quicktime' : 'video/mp4';
  const session = await api<{ assetId: string; uploadUrl: string; headers: Record<string, string> }>(
    '/media/uploads',
    {
      method: 'POST',
      json: { kind: 'listing_clip', contentType, sha256 },
    },
  );
  const id = session.assetId;
  const resumable = await api<{
    uploadId: string | null;
    partSize: number;
    parts: { partNumber: number; sizeBytes: number }[];
  }>(`/media/uploads/${id}/multipart`, { method: 'POST' });

  if (!resumable.uploadId) {
    await withRetry(() => put(session.uploadUrl, file, session.headers, (n) => onProgress(n / file.size)));
    await api(`/media/uploads/${id}/complete`, { method: 'POST' });
    onProgress(1);
    return id;
  }

  const size = resumable.partSize;
  const total = Math.ceil(file.size / size);
  const done = new Map(resumable.parts.map((p) => [p.partNumber, p.sizeBytes]));
  const progress = new Map<number, number>(done);
  const report = () => onProgress([...progress.values()].reduce((a, b) => a + b, 0) / file.size);
  report();
  const todo = Array.from({ length: total }, (_, i) => i + 1).filter((n) => !done.has(n));
  for (let i = 0; i < todo.length; i += 10) {
    if (signal?.aborted) throw new Error('Upload cancelled');
    const batch = todo.slice(i, i + 10);
    const { urls } = await api<{ urls: { partNumber: number; url: string }[] }>(
      `/media/uploads/${id}/multipart/parts`,
      {
        method: 'POST',
        json: { partNumbers: batch },
      },
    );
    // Two parts in flight at a time: steady on mobile data, still quick on Wi-Fi.
    for (let j = 0; j < urls.length; j += 2) {
      await Promise.all(
        urls.slice(j, j + 2).map(({ partNumber, url }) => {
          const blob = file.slice((partNumber - 1) * size, Math.min(file.size, partNumber * size));
          return withRetry(() =>
            put(url, blob, {}, (n) => {
              progress.set(partNumber, n);
              report();
            }),
          );
        }),
      );
    }
  }
  await withRetry(() => api(`/media/uploads/${id}/multipart/complete`, { method: 'POST' }));
  onProgress(1);
  return id;
}
