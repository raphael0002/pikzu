/**
 * A gateway call failed. `retryable` is true for network errors and 5xx/429 (try the
 * status check again later); false for 4xx validation errors (fix the request).
 */
export class GatewayError extends Error {
  constructor(
    readonly gateway: 'esewa' | 'khalti' | 'connectips',
    message: string,
    readonly retryable: boolean,
    readonly httpStatus?: number,
    readonly body?: unknown,
  ) {
    super(`${gateway}: ${message}`);
    this.name = 'GatewayError';
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function requestJson<T>(
  gateway: GatewayError['gateway'],
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(init.timeoutMs ?? 15_000) });
  } catch (error) {
    throw new GatewayError(gateway, `network error: ${(error as Error).message}`, true);
  }
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* keep raw text */
  }
  if (!response.ok) {
    const retryable = response.status >= 500 || response.status === 429;
    throw new GatewayError(gateway, `HTTP ${response.status}`, retryable, response.status, body);
  }
  return body as T;
}

/** Rupee amount (number or "1,385.0" string) → integer paisa. */
export function rupeesToPaisa(value: string | number): number {
  const numeric = typeof value === 'number' ? value : Number(value.replace(/,/g, ''));
  if (!Number.isFinite(numeric) || numeric < 0) throw new Error(`invalid amount ${String(value)}`);
  return Math.round(numeric * 100);
}

/** Integer paisa → "1385" / "1385.50". */
export function paisaToRupees(paisa: number): string {
  if (!Number.isSafeInteger(paisa) || paisa < 0) throw new Error(`invalid paisa ${paisa}`);
  const rest = paisa % 100;
  return rest === 0 ? String(paisa / 100) : `${Math.trunc(paisa / 100)}.${String(rest).padStart(2, '0')}`;
}
