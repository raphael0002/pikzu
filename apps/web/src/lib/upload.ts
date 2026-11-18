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

const MAX_BYTES = 10 * 1024 * 1024;

/**
 * Uploads one photo straight to Cloudinary with a server signature and returns its URL. The
 * signature pins the folder to this user and purpose, so the API can check ownership later.
 */
export async function uploadImage(file: File, purpose: 'support' | 'chat' | 'shop' | 'avatar' | 'listing') {
  if (!file.type.startsWith('image/')) throw new Error('Choose a photo (JPEG, PNG or WebP).');
  if (file.size > MAX_BYTES) throw new Error('That photo is over 10 MB. Choose a smaller one.');
  const s = await api<SignedImageUpload>('/media/images/sign', { method: 'POST', json: { purpose } });
  const form = new FormData();
  form.append('api_key', s.apiKey);
  form.append('timestamp', String(s.timestamp));
  form.append('folder', s.folder);
  form.append('signature', s.signature);
  if (s.allowedFormats) form.append('allowed_formats', s.allowedFormats);
  if (s.transformation) form.append('transformation', s.transformation);
  form.append('file', file);
  const res = await fetch(s.uploadUrl, { method: 'POST', body: form });
  if (!res.ok) throw new Error('Photo upload failed. Please try again.');
  return ((await res.json()) as { secure_url: string }).secure_url;
}
