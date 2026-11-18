import {
  CourierError,
  WebhookAuthError,
  courierJson,
  headerValue,
  secretMatches,
  type CourierAdapter,
  type CreatedShipment,
  type FetchLike,
  type Headers,
  type ShipmentRequest,
  type ShipmentStatus,
  type TrackingEvent,
} from './adapter.js';

export interface PathaoConfig {
  baseUrl: string;
  clientId: string;
  clientSecret: string;
  username: string;
  password: string;
  storeId: number;
  /** Pathao sends this in X-PATHAO-Signature on every webhook. */
  webhookSecret: string;
}

const EVENTS: Record<string, ShipmentStatus> = {
  'order.created': 'booked',
  'order.pickup-requested': 'booked',
  'order.assigned-for-pickup': 'booked',
  'order.picked': 'picked_up',
  'order.at-the-sorting-hub': 'in_transit',
  'order.in-transit': 'in_transit',
  'order.received-at-last-mile-hub': 'in_transit',
  'order.assigned-for-delivery': 'in_transit',
  'order.delivered': 'delivered',
  'order.partial-delivery': 'delivered',
  'order.delivery-failed': 'failed',
  'order.returned': 'returned',
  'order.paid-return': 'returned',
  'order.pickup-cancelled': 'cancelled',
};

const ORDER_STATUS: Record<string, ShipmentStatus> = {
  Pending: 'booked',
  Pickup_Requested: 'booked',
  Picked: 'picked_up',
  In_Transit: 'in_transit',
  Delivered: 'delivered',
  Partial_Delivery: 'delivered',
  Delivery_Failed: 'failed',
  Return: 'returned',
  Returned: 'returned',
  Cancelled: 'cancelled',
};

export function mapPathaoEvent(event: string): ShipmentStatus | null {
  return EVENTS[event] ?? null;
}

/** Pathao Parcel merchant ("Aladdin") API — same-day delivery inside the valley. */
export class PathaoAdapter implements CourierAdapter {
  readonly code = 'pathao' as const;
  private token: { value: string; expiresAt: number } | undefined;

  constructor(
    private readonly config: PathaoConfig,
    private readonly fetchImpl: FetchLike = fetch,
  ) {}

  private async headers(): Promise<Record<string, string>> {
    if (!this.token || this.token.expiresAt < Date.now() + 60_000) {
      const body = await courierJson<{ access_token: string; expires_in: number }>(
        'pathao',
        this.fetchImpl,
        `${this.config.baseUrl}/aladdin/api/v1/issue-token`,
        {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            client_id: this.config.clientId,
            client_secret: this.config.clientSecret,
            username: this.config.username,
            password: this.config.password,
            grant_type: 'password',
          }),
        },
      );
      this.token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    }
    return { authorization: `Bearer ${this.token.value}`, 'content-type': 'application/json' };
  }

  /** zoneCode is "<city_id>:<zone_id>" from courier_zones. */
  private zone(zoneCode: string): { city: number; zone: number } {
    const [city, zone] = zoneCode.split(':').map(Number);
    if (!city || !zone)
      throw new CourierError('pathao', `invalid zone code "${zoneCode}" (expected city:zone)`);
    return { city, zone };
  }

  async quote(input: { zoneCode: string; weightKg: number }): Promise<{ feePaisa: number }> {
    const { city, zone } = this.zone(input.zoneCode);
    const body = await courierJson<{ data: { final_price: number } }>(
      'pathao',
      this.fetchImpl,
      `${this.config.baseUrl}/aladdin/api/v1/merchant/price-plan`,
      {
        method: 'POST',
        headers: await this.headers(),
        body: JSON.stringify({
          store_id: this.config.storeId,
          item_type: 2,
          delivery_type: 48,
          item_weight: input.weightKg,
          recipient_city: city,
          recipient_zone: zone,
        }),
      },
    );
    return { feePaisa: Math.round(body.data.final_price * 100) };
  }

  async create(request: ShipmentRequest): Promise<CreatedShipment> {
    const { city, zone } = this.zone(request.zoneCode);
    const body = await courierJson<{ data: { consignment_id: string; delivery_fee?: number } }>(
      'pathao',
      this.fetchImpl,
      `${this.config.baseUrl}/aladdin/api/v1/orders`,
      {
        method: 'POST',
        headers: await this.headers(),
        body: JSON.stringify({
          store_id: this.config.storeId,
          merchant_order_id: request.reference,
          recipient_name: request.recipient.name,
          recipient_phone: request.recipient.phone,
          recipient_address: request.recipient.address,
          recipient_city: city,
          recipient_zone: zone,
          delivery_type: 48,
          item_type: 2,
          special_instruction: request.instruction ?? '',
          item_quantity: 1,
          item_weight: request.weightKg,
          amount_to_collect: request.codAmountPaisa / 100,
          item_description: request.description.slice(0, 200),
        }),
      },
    );
    return {
      courierRef: body.data.consignment_id,
      ...(body.data.delivery_fee !== undefined
        ? { deliveryFeePaisa: Math.round(body.data.delivery_fee * 100) }
        : {}),
    };
  }

  async cancel(courierRef: string): Promise<void> {
    await courierJson(
      'pathao',
      this.fetchImpl,
      `${this.config.baseUrl}/aladdin/api/v1/orders/${encodeURIComponent(courierRef)}/cancel`,
      {
        method: 'POST',
        headers: await this.headers(),
      },
    );
  }

  async track(courierRef: string): Promise<TrackingEvent[]> {
    const body = await courierJson<{
      data: { consignment_id: string; order_status: string; order_status_slug?: string; updated_at: string };
    }>(
      'pathao',
      this.fetchImpl,
      `${this.config.baseUrl}/aladdin/api/v1/orders/${encodeURIComponent(courierRef)}/info`,
      { headers: await this.headers() },
    );
    const raw = body.data.order_status_slug ?? body.data.order_status;
    const status = ORDER_STATUS[raw];
    if (!status) return [];
    return [
      {
        courierRef,
        status,
        occurredAt: parseTime(body.data.updated_at),
        dedupeKey: `pathao:${courierRef}:${raw}:${body.data.updated_at}`,
        raw: body,
      },
    ];
  }

  parseWebhook(headers: Headers, body: unknown): TrackingEvent[] {
    if (!secretMatches(headerValue(headers, 'x-pathao-signature'), this.config.webhookSecret)) {
      throw new WebhookAuthError('pathao');
    }
    const payload = body as {
      consignment_id?: string;
      event?: string;
      updated_at?: string;
      timestamp?: string;
      collected_amount?: number;
    };
    const status = payload.event ? mapPathaoEvent(payload.event) : null;
    if (!payload.consignment_id || !status) return [];
    const at = payload.updated_at ?? payload.timestamp ?? new Date().toISOString();
    return [
      {
        courierRef: payload.consignment_id,
        status,
        occurredAt: parseTime(at),
        dedupeKey: `pathao:${payload.consignment_id}:${payload.event}:${at}`,
        ...(payload.collected_amount !== undefined
          ? { codCollectedPaisa: Math.round(payload.collected_amount * 100) }
          : {}),
        raw: body,
      },
    ];
  }
}

function parseTime(value: string): Date {
  const date = new Date(value.includes('T') ? value : `${value.replace(' ', 'T')}+05:45`);
  return Number.isNaN(date.getTime()) ? new Date() : date;
}
