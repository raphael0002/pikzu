import 'server-only';
import { cookies } from 'next/headers';
import { emitPostHogLog } from './posthog-logger';

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

/** Server Components: call the API directly, forwarding the visitor's session cookie. */
export async function serverApi<T>(path: string, init: { revalidate?: number } = {}): Promise<T | null> {
  const cookieHeader = (await cookies()).toString();
  const response = await fetch(`${API_ORIGIN}/v1${path}`, {
    headers: cookieHeader ? { cookie: cookieHeader } : {},
    ...(cookieHeader ? { cache: 'no-store' } : { next: { revalidate: init.revalidate ?? 30 } }),
  });
  emitPostHogLog('Server API response received', {
    operation: 'server_api_request',
    outcome: response.ok ? 'success' : 'error',
    response_status: response.status,
  });
  if (response.status === 404 || response.status === 401) return null;
  if (!response.ok) throw new Error(`API ${path} failed with ${response.status}`);
  return (await response.json()) as T;
}
