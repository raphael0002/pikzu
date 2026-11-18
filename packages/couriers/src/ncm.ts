import {
  WebhookAuthError,
  courierJson,
  headerValue,
  paisaToRupees,
  secretMatches,
  type CourierAdapter,
  type CreatedShipment,
  type FetchLike,
  type Headers,
  type ShipmentRequest,
  type ShipmentStatus,
  type TrackingEvent,
} from './adapter.js';

export interface NcmConfig {
  baseUrl: string;
  apiToken: string;
  /** Branch where NCM collects from our sellers (Kathmandu valley hub). */
  pickupBranch: string;
  /** NCM does not sign webhooks; we require this secret in a header set on the portal. */
  webhookSecret: string;
}

/** Ordered rules: first match wins. Unknown statuses are ignored (logged by the caller). */
const STATUS_RULES: [RegExp, ShipmentStatus][] = [
  [/cancel/i, 'cancelled'],
  [/return/i, 'returned'],
  [/undeliver|fail/i, 'failed'],
  [/^delivered$/i, 'delivered'],
  [/pickup complete|picked/i, 'picked_up'],
  [/dispatch|arriv|sent for delivery|transit/i, 'in_transit'],
  [/pickup order created|sent for pickup|order created/i, 'booked'],
];

export function mapNcmStatus(status: string): ShipmentStatus | null {
  return STATUS_RULES.find(([pattern]) => pattern.test(status.trim()))?.[1] ?? null;
}

/** Nepal Can Move — nationwide delivery. https://portal.nepalcanmove.com */
export class NcmAdapter implements CourierAdapter {
  readonly code = 'ncm' as const;

  constructor(
    private readonly config: NcmConfig,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private headers() {
    return { authorization: `Token ${this.config.apiToken}`, 'content-type': 'application/json' };
  }

  async quote(input: { zoneCode: string; weightKg: number }): Promise<{ feePaisa: number }> {
    const url = new URL(`${this.config.baseUrl}/shipping-rate`);
    url.searchParams.set('creation', this.config.pickupBranch);
    url.searchParams.set('destination', input.zoneCode);
    url.searchParams.set('type', 'Pickup/Collect');
    const body = await courierJson<{ charge: number | string }>('ncm', this.fetchImpl, url.toString(), {
      headers: this.headers(),
    });
    return { feePaisa: Math.round(Number(body.charge) * 100) };
  }

  async create(request: ShipmentRequest): Promise<CreatedShipment> {
    const body = await courierJson<{ orderid: number | string }>(
      'ncm',
      this.fetchImpl,
      `${this.config.baseUrl}/order/create`,
      {
        method: 'POST',
        headers: this.headers(),
        body: JSON.stringify({
          name: request.recipient.name,
          phone: request.recipient.phone,
          cod_charge: paisaToRupees(request.codAmountPaisa),
          address: request.recipient.address,
          fbranch: this.config.pickupBranch,
          branch: request.zoneCode,
          package: request.description.slice(0, 100),
          vref_id: request.reference,
          instruction: request.instruction ?? '',
        }),
      },
    );
    return { courierRef: String(body.orderid) };
  }

  async cancel(courierRef: string): Promise<void> {
    await courierJson('ncm', this.fetchImpl, `${this.config.baseUrl}/order/cancel`, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ orderid: courierRef }),
    });
  }

  async track(courierRef: string): Promise<TrackingEvent[]> {
    const rows = await courierJson<{ orderid: number | string; status: string; added_time: string }[]>(
      'ncm',
      this.fetchImpl,
      `${this.config.baseUrl}/order/status?id=${encodeURIComponent(courierRef)}`,
      { headers: this.headers() },
    );
    return rows.flatMap((row) =>
      this.event(String(row.orderid ?? courierRef), row.status, row.added_time, row),
    );
  }

  parseWebhook(headers: Headers, body: unknown): TrackingEvent[] {
    if (!secretMatches(headerValue(headers, 'x-pikzu-webhook-secret'), this.config.webhookSecret)) {
      throw new WebhookAuthError('ncm');
    }
    const payload = body as {
      order_id?: number | string;
      orderid?: number | string;
      status?: string;
      timestamp?: string;
    };
    const ref = payload.order_id ?? payload.orderid;
    if (ref === undefined || !payload.status) return [];
    return this.event(String(ref), payload.status, payload.timestamp ?? new Date().toISOString(), body);
  }

  private event(courierRef: string, status: string, at: string, raw: unknown): TrackingEvent[] {
    const mapped = mapNcmStatus(status);
    if (!mapped) return [];
    const occurredAt = new Date(at.includes('T') || at.includes('Z') ? at : at.replace(' ', 'T'));
    return [
      {
        courierRef,
        status: mapped,
        occurredAt: Number.isNaN(occurredAt.getTime()) ? new Date() : occurredAt,
        dedupeKey: `ncm:${courierRef}:${status}:${at}`,
        raw,
      },
    ];
  }
}
