/** Browser-side API client. Same-origin `/v1` (rewritten to the API), cookies included. */
export class ApiError extends Error {
  constructor(
    readonly status: number,
    readonly code: string | undefined,
    message: string,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

export async function api<T>(path: string, init: RequestInit & { json?: unknown } = {}): Promise<T> {
  const { json, headers, ...rest } = init;
  const response = await fetch(`/v1${path}`, {
    credentials: 'include',
    ...rest,
    headers: {
      ...(json !== undefined ? { 'content-type': 'application/json' } : {}),
      ...headers,
    },
    ...(json !== undefined ? { body: JSON.stringify(json) } : {}),
  });
  if (response.status === 204) return undefined as T;
  const body = (await response.json().catch(() => ({}))) as {
    detail?: string;
    title?: string;
    code?: string;
    /** Better Auth errors (/v1/auth/*) carry a message instead of detail. */
    message?: string;
  };
  if (!response.ok)
    throw new ApiError(
      response.status,
      body.code,
      body.detail ?? body.message ?? body.title ?? 'Something went wrong',
    );
  return body as T;
}

export const errorMessage = (error: unknown) =>
  error instanceof Error ? error.message : 'Something went wrong. Please try again.';
