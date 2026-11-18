import { timingSafeEqual } from 'node:crypto';

export type ShipmentStatus =
  'booked' | 'picked_up' | 'in_transit' | 'delivered' | 'failed' | 'returned' | 'cancelled';

export interface ShipmentRequest {
  /** Our order number, sent as the merchant reference. */
  reference: string;
  recipient: { name: string; phone: string; address: string; district: string; municipality: string };
  /** Courier-specific destination code from courier_zones (NCM branch, Pathao "city:zone"). */
  zoneCode: string;
  /** 0 for prepaid orders. */
  codAmountPaisa: number;
  weightKg: number;
  description: string;
  instruction?: string;
}

export interface CreatedShipment {
  courierRef: string;
  deliveryFeePaisa?: number;
}

export interface TrackingEvent {
  courierRef: string;
  status: ShipmentStatus;
  occurredAt: Date;
  /** Unique per real-world event, so webhook retries and polling don't double-apply. */
  dedupeKey: string;
  codCollectedPaisa?: number;
  raw: unknown;
}

export type Headers = Record<string, string | string[] | undefined>;

/** One interface for every courier (plan: quote, create, cancel, track, parseWebhook). */
export interface CourierAdapter {
  readonly code: 'ncm' | 'pathao';
  quote(input: { zoneCode: string; weightKg: number }): Promise<{ feePaisa: number }>;
  create(request: ShipmentRequest): Promise<CreatedShipment>;
  cancel(courierRef: string): Promise<void>;
  track(courierRef: string): Promise<TrackingEvent[]>;
  /** Verifies authenticity and normalises the payload. Throws WebhookAuthError. */
  parseWebhook(headers: Headers, body: unknown): TrackingEvent[];
}

export class WebhookAuthError extends Error {
  constructor(courier: string) {
    super(`${courier} webhook failed authentication`);
    this.name = 'WebhookAuthError';
  }
}

export class CourierError extends Error {
  constructor(
    readonly courier: string,
    message: string,
    readonly httpStatus?: number,
    readonly body?: unknown,
  ) {
    super(`${courier}: ${message}`);
    this.name = 'CourierError';
  }
}

export type FetchLike = (input: string, init?: RequestInit) => Promise<Response>;

export async function courierJson<T>(
  courier: string,
  fetchImpl: FetchLike,
  url: string,
  init: RequestInit = {},
): Promise<T> {
  let response: Response;
  try {
    response = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(20_000) });
  } catch (error) {
    throw new CourierError(courier, `network error: ${(error as Error).message}`);
  }
  const text = await response.text();
  let body: unknown = text;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    /* keep raw */
  }
  if (!response.ok) throw new CourierError(courier, `HTTP ${response.status}`, response.status, body);
  return body as T;
}

export function headerValue(headers: Headers, name: string): string | undefined {
  const value = headers[name.toLowerCase()];
  return Array.isArray(value) ? value[0] : value;
}

export function secretMatches(provided: string | undefined, expected: string): boolean {
  if (!provided || !expected) return false;
  const a = Buffer.from(provided);
  const b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}

export const paisaToRupees = (paisa: number) =>
  paisa % 100 === 0 ? String(paisa / 100) : (paisa / 100).toFixed(2);
