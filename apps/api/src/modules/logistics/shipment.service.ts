import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
  UnauthorizedException,
} from '@nestjs/common';
import { WebhookAuthError, type Headers, type ShipmentStatus, type TrackingEvent } from '@pikzu/couriers';
import { Prisma, PrismaClient, type Shipment } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import type { AuthUser } from '../identity/decorators.js';
import type { AddressView } from '../orders/address.service.js';
import { OrderStateService, type Actor } from '../orders/order-state.service.js';
import { CourierRegistry } from './courier-registry.js';

const ADDRESS_CONTEXT = 'orders.shipping_address';
const PROGRESS: Record<ShipmentStatus, number> = {
  booked: 0,
  picked_up: 1,
  in_transit: 2,
  delivered: 3,
  failed: 3,
  returned: 3,
  cancelled: 3,
};
const TERMINAL = new Set<ShipmentStatus>(['delivered', 'failed', 'returned', 'cancelled']);
const POLL_AFTER_MS = 30 * 60_000;

@Injectable()
export class ShipmentService {
  private readonly logger = new Logger(ShipmentService.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly couriers: CourierRegistry,
    private readonly states: OrderStateService,
    private readonly cipher: FieldCipher,
    private readonly audit: AuditService,
  ) {}

  /** Seller packed the item: book the courier pickup (idempotent). */
  async book(seller: AuthUser, orderId: string, weightKg: number) {
    const order = await this.db.order.findFirst({
      where: { id: orderId, seller: { userId: seller.id } },
      include: { items: { select: { titleSnapshot: true } }, shipment: true },
    });
    if (!order)
      throw new NotFoundException({
        message: 'Only the shop that sold this order can book its pickup',
        code: 'NOT_YOUR_SALE',
      });
    if (order.shipment && order.shipment.status !== 'cancelled') return this.present(order.shipment);
    const ready =
      (order.paymentMethod === 'cod' && order.state === 'CREATED') ||
      (order.paymentMethod !== 'cod' && order.state === 'PAID_HELD');
    if (!ready)
      throw new ConflictException({ message: 'This order is not ready to ship', code: 'NOT_READY_TO_SHIP' });

    const courier = order.courier ?? 'ncm';
    const adapter = this.couriers.find(courier);
    // No connected API, or the API courier has no zone for this place (remote districts, and
    // later addresses abroad): never a dead end for the seller; ops book it by hand instead.
    const zone = adapter
      ? await this.zone(courier, order.shippingDistrict, order.shippingMunicipality).catch(() => null)
      : null;
    if (!adapter || !zone) {
      // Manual courier (Upaya, or an API courier not connected yet): ops book it from the
      // admin console. Record that the seller has packed it so it shows in ops' queue.
      await this.audit.record({
        actorUserId: seller.id,
        action: 'shipment.pickup_requested',
        targetType: 'order',
        targetId: order.id,
        metadata: { courier, weightKg, reason: adapter ? 'zone_not_served' : 'manual_courier' },
      });
      return { status: 'awaiting_booking' as const, courier };
    }
    const address = this.cipher.decryptJson<AddressView>(order.shippingAddressEnc, ADDRESS_CONTEXT);
    const cod = order.paymentMethod === 'cod';

    let created;
    try {
      created = await adapter.create({
        reference: order.number,
        recipient: {
          name: address.recipientName,
          phone: address.phone,
          address: `${address.tole}, near ${address.landmark}, ${address.municipality}-${address.ward}, ${address.district}`,
          district: address.district,
          municipality: address.municipality,
        },
        zoneCode: zone,
        codAmountPaisa: cod ? order.totalPaisa : 0,
        weightKg,
        description: order.items.map((i) => i.titleSnapshot).join(', '),
        instruction: cod
          ? 'Check then pay: let the buyer inspect the item with you before paying.'
          : 'Prepaid order. Do not collect cash.',
      });
    } catch (error) {
      this.logger.warn(`booking ${courier} for ${order.number} failed: ${(error as Error).message}`);
      throw new BadGatewayException({
        message: `${courier} booking failed, try again`,
        code: 'COURIER_ERROR',
      });
    }

    try {
      return await this.recordBooking(order.id, courier, created.courierRef, cod ? order.totalPaisa : 0, {
        type: 'seller',
        id: seller.id,
      });
    } catch (error) {
      // Our transaction failed after the courier accepted: release their booking.
      await adapter.cancel(created.courierRef).catch(() => undefined);
      throw error;
    }
  }

  /** Ops fallback when a courier API is down or not connected yet. */
  async bookManually(staff: AuthUser, orderId: string, courier: string, courierRef: string, ip?: string) {
    const order = await this.db.order.findUnique({ where: { id: orderId } });
    if (!order) throw new NotFoundException();
    if (!(await this.db.courier.findUnique({ where: { code: courier } }))) {
      throw new NotFoundException({ message: `Unknown courier ${courier}`, code: 'COURIER_NOT_FOUND' });
    }
    const shipment = await this.recordBooking(
      orderId,
      courier,
      courierRef,
      order.paymentMethod === 'cod' ? order.totalPaisa : 0,
      {
        type: 'admin',
        id: staff.id,
      },
    );
    await this.audit.record({
      actorUserId: staff.id,
      action: 'shipment.manual_booking',
      targetType: 'order',
      targetId: orderId,
      metadata: { courier, courierRef },
      ...(ip ? { ip } : {}),
    });
    return shipment;
  }

  private async recordBooking(
    orderId: string,
    courier: string,
    courierRef: string,
    codAmountPaisa: number,
    actor: Actor,
  ) {
    const shipment = await this.db.$transaction(async (tx) => {
      const row = await tx.shipment.upsert({
        where: { orderId },
        create: { orderId, courier, courierRef, codAmountPaisa, status: 'booked' },
        update: {
          courier,
          courierRef,
          codAmountPaisa,
          status: 'booked',
          pickedUpAt: null,
          deliveredAt: null,
        },
      });
      await this.states.applyInTx(tx, orderId, 'COURIER_BOOKED', actor, { courier });
      return row;
    });
    return this.present(shipment);
  }

  async handleWebhook(courier: string, headers: Headers, body: unknown): Promise<{ applied: number }> {
    const adapter = this.couriers.find(courier);
    if (!adapter) throw new NotFoundException();
    let events: TrackingEvent[];
    try {
      events = adapter.parseWebhook(headers, body);
    } catch (error) {
      if (error instanceof WebhookAuthError) throw new UnauthorizedException();
      throw error;
    }
    let applied = 0;
    for (const event of events)
      if (await this.apply(courier, event, { type: 'courier', id: courier })) applied++;
    return { applied };
  }

  /** Support records a status the courier gave by phone (no webhook). */
  async manualEvent(
    staff: AuthUser,
    orderId: string,
    status: ShipmentStatus,
    note: string | undefined,
    ip?: string,
  ) {
    const shipment = await this.db.shipment.findUnique({ where: { orderId } });
    if (!shipment)
      throw new NotFoundException({ message: 'No shipment for this order', code: 'NO_SHIPMENT' });
    await this.apply(
      shipment.courier,
      {
        courierRef: shipment.courierRef,
        status,
        occurredAt: new Date(),
        dedupeKey: `manual:${shipment.id}:${status}:${Date.now()}`,
        raw: { manual: true, note },
      },
      { type: 'admin', id: staff.id },
    );
    await this.audit.record({
      actorUserId: staff.id,
      action: 'shipment.manual_event',
      targetType: 'order',
      targetId: orderId,
      metadata: { status, note },
      ...(ip ? { ip } : {}),
    });
    return this.present(await this.db.shipment.findUniqueOrThrow({ where: { orderId } }));
  }

  /** Every 15 minutes: pull status for shipments whose webhooks went quiet. */
  async poll(): Promise<number> {
    const stale = await this.db.shipment.findMany({
      where: {
        status: { in: ['booked', 'picked_up', 'in_transit'] },
        OR: [{ lastPolledAt: null }, { lastPolledAt: { lte: new Date(Date.now() - POLL_AFTER_MS) } }],
      },
      take: 100,
    });
    for (const shipment of stale) {
      const adapter = this.couriers.find(shipment.courier);
      if (!adapter) continue;
      try {
        for (const event of await adapter.track(shipment.courierRef)) {
          await this.apply(shipment.courier, event, { type: 'courier', id: shipment.courier });
        }
      } catch (error) {
        this.logger.warn(`poll ${shipment.courier}/${shipment.courierRef}: ${(error as Error).message}`);
      }
      await this.db.shipment.update({ where: { id: shipment.id }, data: { lastPolledAt: new Date() } });
    }
    return stale.length;
  }

  /**
   * Applies one tracking event: dedupes it, advances the shipment monotonically and
   * moves the order (PICKED_UP / DELIVERED / DELIVERY_FAILED) in the same transaction.
   */
  private async apply(courier: string, event: TrackingEvent, actor: Actor): Promise<boolean> {
    const shipment = await this.db.shipment.findUnique({
      where: { courier_courierRef: { courier, courierRef: event.courierRef } },
    });
    if (!shipment) {
      this.logger.warn(`event for unknown ${courier} shipment ${event.courierRef}`);
      return false;
    }
    try {
      return await this.db.$transaction(async (tx) => {
        await tx.shipmentEvent.create({
          data: {
            shipmentId: shipment.id,
            status: event.status,
            raw: event.raw as Prisma.InputJsonObject,
            occurredAt: event.occurredAt,
            dedupeKey: event.dedupeKey,
          },
        });
        const current = shipment.status as ShipmentStatus;
        if (TERMINAL.has(current) || PROGRESS[event.status] < PROGRESS[current]) return true;

        await tx.shipment.update({
          where: { id: shipment.id },
          data: {
            status: event.status,
            lastRaw: event.raw as Prisma.InputJsonObject,
            ...(event.status === 'picked_up' ? { pickedUpAt: event.occurredAt } : {}),
            ...(event.status === 'delivered' ? { deliveredAt: event.occurredAt } : {}),
          },
        });

        const order = await tx.order.findUniqueOrThrow({ where: { id: shipment.orderId } });
        const advance = async (from: string, orderEvent: 'PICKED_UP' | 'DELIVERED' | 'DELIVERY_FAILED') => {
          if ((await tx.order.findUniqueOrThrow({ where: { id: order.id } })).state === from) {
            await this.states.applyInTx(tx, order.id, orderEvent, actor, {
              payload: { courier, dedupeKey: event.dedupeKey },
            });
          }
        };
        if (event.status === 'picked_up' || event.status === 'in_transit')
          await advance('READY_FOR_PICKUP', 'PICKED_UP');
        if (event.status === 'delivered') {
          await advance('READY_FOR_PICKUP', 'PICKED_UP');
          await advance('IN_TRANSIT', 'DELIVERED');
        }
        if (event.status === 'failed' || event.status === 'returned')
          await advance('IN_TRANSIT', 'DELIVERY_FAILED');
        return true;
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return false; // duplicate
      throw error;
    }
  }

  private async zone(courier: string, district: string, municipality: string): Promise<string> {
    const zone = await this.db.courierZone.findFirst({
      where: { courier, district, municipality: { in: [municipality, ''] } },
      orderBy: { municipality: 'desc' },
    });
    if (!zone)
      throw new ConflictException({
        message: `${courier} does not serve ${district}`,
        code: 'ZONE_NOT_SERVED',
      });
    return zone.zoneCode;
  }

  present(shipment: Shipment) {
    return {
      id: shipment.id,
      orderId: shipment.orderId,
      courier: shipment.courier,
      courierRef: shipment.courierRef,
      status: shipment.status,
      codAmountPaisa: shipment.codAmountPaisa,
      pickedUpAt: shipment.pickedUpAt,
      deliveredAt: shipment.deliveredAt,
    };
  }
}
