import { api } from './api';

interface SignedImageUpload {
  apiKey: string;
  timestamp: number;
  folder: string;
  signature: string;
  uploadUrl: string;
  allowedFormats?: string;
  transformation?: string;
}

/** Uploads a cropped banner straight to Cloudinary (admin-only `banner` signature). */
export async function uploadBanner(file: File): Promise<string> {
  const s = await api<SignedImageUpload>('/media/images/sign', {
    method: 'POST',
    json: { purpose: 'banner' },
  });
  const form = new FormData();
  form.append('api_key', s.apiKey);
  form.append('timestamp', String(s.timestamp));
  form.append('folder', s.folder);
  form.append('signature', s.signature);
  if (s.allowedFormats) form.append('allowed_formats', s.allowedFormats);
  if (s.transformation) form.append('transformation', s.transformation);
  form.append('file', file);
  const res = await fetch(s.uploadUrl, { method: 'POST', body: form });
  if (!res.ok) throw new Error('Upload failed. Please try again.');
  return ((await res.json()) as { secure_url: string }).secure_url;
}
