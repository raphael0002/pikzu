import {
  Body,
  ConflictException,
  Controller,
  Delete,
  Get,
  HttpCode,
  Injectable,
  Ip,
  NotFoundException,
  Param,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { NEPAL_PROVINCES } from '@pikzu/contracts';
import { PrismaClient, type Prisma } from '@pikzu/db';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuditService } from '../../platform/audit/audit.service.js';
import { pageFields, type PageInput } from '../../platform/http/paging.js';
import { CurrentUser, Roles, type AuthUser } from '../identity/decorators.js';
import { CourierRegistry } from './courier-registry.js';

const DISTRICTS = new Set(NEPAL_PROVINCES.flatMap((p) => p.districts));
const code = z.string().regex(/^[a-z][a-z0-9_]{1,29}$/, 'Lowercase letters, digits and _ (2–30)');
const trackingUrl = z
  .url()
  .max(300)
  .refine((u) => u.startsWith('https://'), 'Use an https link')
  .nullable()
  .optional();

class CourierDto extends createZodDto(
  z.object({
    code,
    name: z.string().trim().min(2).max(60),
    mode: z.enum(['api', 'manual']).default('manual'),
    phone: z.string().trim().max(30).nullable().optional(),
    trackingUrl,
    sort: z.number().int().min(0).max(100).default(10),
  }),
) {}
class CourierPatchDto extends createZodDto(
  z.object({
    name: z.string().trim().min(2).max(60).optional(),
    mode: z.enum(['api', 'manual']).optional(),
    active: z.boolean().optional(),
    phone: z.string().trim().max(30).nullable().optional(),
    trackingUrl,
    sort: z.number().int().min(0).max(100).optional(),
  }),
) {}
const zone = z.object({
  district: z.string().refine((d) => DISTRICTS.has(d), 'Unknown district'),
  municipality: z.string().trim().max(80).default(''),
  zoneCode: z.string().trim().min(1).max(60),
  deliveryFeePaisa: z.number().int().min(0).max(1_000_000),
  etaDays: z.number().int().min(1).max(30),
  codSupported: z.boolean().default(true),
});
class ZonesDto extends createZodDto(z.object({ zones: z.array(zone).min(1).max(500) })) {}
class ZoneKeyDto extends createZodDto(
  z.object({ district: z.string().max(60), municipality: z.string().max(80).default('') }),
) {}
class PickupQuery extends createZodDto(z.object({ ...pageFields, courier: code.optional() })) {}

/**
 * Admin: delivery partners and where they deliver. Ops add couriers (API or manual), switch
 * them on/off, and set the fee, ETA and cash-on-delivery per district (or municipality).
 */
@Injectable()
export class CourierAdminService {
  constructor(
    private readonly db: PrismaClient,
    private readonly registry: CourierRegistry,
    private readonly audit: AuditService,
  ) {}

  async list() {
    const [couriers, counts] = await Promise.all([
      this.db.courier.findMany({ orderBy: [{ sort: 'asc' }, { name: 'asc' }] }),
      this.db.courierZone.groupBy({ by: ['courier'], _count: { _all: true } }),
    ]);
    const zones = new Map(counts.map((c) => [c.courier, c._count._all]));
    return couriers.map((c) => ({
      ...c,
      zones: zones.get(c.code) ?? 0,
      // API couriers book themselves only once their credentials are configured.
      connected: Boolean(this.registry.find(c.code)),
    }));
  }

  async create(staff: AuthUser, dto: CourierDto, ip?: string) {
    if (await this.db.courier.findUnique({ where: { code: dto.code } })) {
      throw new ConflictException({ message: 'A courier with this code exists', code: 'COURIER_EXISTS' });
    }
    const courier = await this.db.courier.create({
      data: { ...dto, phone: dto.phone ?? null, trackingUrl: dto.trackingUrl ?? null },
    });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'courier.create',
      targetType: 'courier',
      targetId: dto.code,
      metadata: { ...dto },
      ...(ip ? { ip } : {}),
    });
    return courier;
  }

  async update(staff: AuthUser, courierCode: string, dto: CourierPatchDto, ip?: string) {
    await this.find(courierCode);
    const courier = await this.db.courier.update({ where: { code: courierCode }, data: dto });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'courier.update',
      targetType: 'courier',
      targetId: courierCode,
      metadata: { ...dto },
      ...(ip ? { ip } : {}),
    });
    return courier;
  }

  async zones(courierCode: string) {
    await this.find(courierCode);
    return this.db.courierZone.findMany({
      where: { courier: courierCode },
      orderBy: [{ district: 'asc' }, { municipality: 'asc' }],
    });
  }

  /** Adds or updates zones (bulk: e.g. one fee for a whole province). */
  async upsertZones(staff: AuthUser, courierCode: string, dto: ZonesDto, ip?: string) {
    await this.find(courierCode);
    await this.db.$transaction(
      dto.zones.map((z) =>
        this.db.courierZone.upsert({
          where: {
            courier_district_municipality: {
              courier: courierCode,
              district: z.district,
              municipality: z.municipality,
            },
          },
          create: { ...z, courier: courierCode },
          update: z,
        }),
      ),
    );
    await this.audit.record({
      actorUserId: staff.id,
      action: 'courier.zones_upsert',
      targetType: 'courier',
      targetId: courierCode,
      metadata: { count: dto.zones.length, districts: dto.zones.map((z) => z.district).slice(0, 80) },
      ...(ip ? { ip } : {}),
    });
    return this.zones(courierCode);
  }

  async deleteZone(staff: AuthUser, courierCode: string, key: ZoneKeyDto, ip?: string) {
    const { count } = await this.db.courierZone.deleteMany({
      where: { courier: courierCode, district: key.district, municipality: key.municipality },
    });
    if (!count) throw new NotFoundException();
    await this.audit.record({
      actorUserId: staff.id,
      action: 'courier.zone_delete',
      targetType: 'courier',
      targetId: courierCode,
      metadata: { ...key },
      ...(ip ? { ip } : {}),
    });
  }

  /**
   * Pickups ops must book by hand: paid (or cash-on-delivery) orders with no shipment whose
   * courier has no connected API. Sellers who tapped "It's packed" come first.
   */
  async pickups({ courier, q, limit, offset }: PageInput & { courier?: string | undefined }) {
    const term = q?.trim();
    // Couriers with a connected API book themselves; no courier means the default (ncm).
    const connected = this.registry.connected();
    const where: Prisma.OrderWhereInput = {
      shipment: null,
      ...(courier ? { courier } : {}),
      AND: [
        {
          OR: [
            { paymentMethod: 'cod', state: 'CREATED' },
            { paymentMethod: { not: 'cod' }, state: 'PAID_HELD' },
          ],
        },
        ...(!connected.length
          ? []
          : connected.includes('ncm')
            ? [{ courier: { not: null, notIn: connected } }]
            : [{ OR: [{ courier: null }, { courier: { notIn: connected } }] }]),
        ...(term
          ? [
              {
                OR: [
                  { number: term.toUpperCase().replace(/^#/, '') },
                  { seller: { handle: { contains: term.replace(/^@/, '').toLowerCase() } } },
                ],
              },
            ]
          : []),
      ],
    };
    // "It's packed" first, then oldest: rank the (small) backlog by id, then load one page.
    // ponytail: ranks up to 2000 waiting orders in memory; move packed-at into SQL if it grows past that.
    const ranked = await this.db.order.findMany({
      where,
      orderBy: { createdAt: 'asc' },
      take: 2000,
      select: { id: true },
    });
    const requests = await this.db.auditLog.findMany({
      where: {
        action: 'shipment.pickup_requested',
        targetType: 'order',
        targetId: { in: ranked.map((o) => o.id) },
      },
      select: { targetId: true, at: true, metadata: true },
    });
    const packed = new Map(requests.map((r) => [r.targetId, r]));
    const pageIds = ranked
      .map((o) => o.id)
      .sort((a, b) => Number(packed.has(b)) - Number(packed.has(a)))
      .slice(offset, offset + limit);
    const orders = await this.db.order.findMany({
      where: { id: { in: pageIds } },
      select: {
        id: true,
        number: true,
        courier: true,
        paymentMethod: true,
        totalPaisa: true,
        shippingDistrict: true,
        shippingMunicipality: true,
        createdAt: true,
        seller: { select: { handle: true, displayName: true, city: true } },
        items: { select: { titleSnapshot: true } },
      },
    });
    const byId = new Map(orders.map((o) => [o.id, o]));
    return {
      total: ranked.length,
      items: pageIds.flatMap((id) => {
        const o = byId.get(id);
        return o
          ? [
              {
                ...o,
                title: o.items[0]?.titleSnapshot ?? '',
                itemCount: o.items.length,
                packedAt: packed.get(o.id)?.at ?? null,
                weightKg: (packed.get(o.id)?.metadata as { weightKg?: number } | undefined)?.weightKg ?? null,
              },
            ]
          : [];
      }),
    };
  }

  private async find(courierCode: string) {
    const courier = await this.db.courier.findUnique({ where: { code: courierCode } });
    if (!courier) throw new NotFoundException({ message: 'Courier not found', code: 'COURIER_NOT_FOUND' });
    return courier;
  }
}

@ApiTags('admin')
@Controller('admin')
export class CourierAdminController {
  constructor(private readonly couriers: CourierAdminService) {}

  @Roles('support')
  @Get('couriers')
  list() {
    return this.couriers.list();
  }

  @Roles('admin')
  @Post('couriers')
  create(@CurrentUser() staff: AuthUser, @Body() dto: CourierDto, @Ip() ip: string) {
    return this.couriers.create(staff, dto, ip);
  }

  @Roles('admin')
  @Patch('couriers/:code')
  update(
    @CurrentUser() staff: AuthUser,
    @Param('code') courierCode: string,
    @Body() dto: CourierPatchDto,
    @Ip() ip: string,
  ) {
    return this.couriers.update(staff, courierCode, dto, ip);
  }

  @Roles('support')
  @Get('couriers/:code/zones')
  zones(@Param('code') courierCode: string) {
    return this.couriers.zones(courierCode);
  }

  @Roles('admin')
  @Put('couriers/:code/zones')
  upsertZones(
    @CurrentUser() staff: AuthUser,
    @Param('code') courierCode: string,
    @Body() dto: ZonesDto,
    @Ip() ip: string,
  ) {
    return this.couriers.upsertZones(staff, courierCode, dto, ip);
  }

  @Roles('admin')
  @Delete('couriers/:code/zones')
  @HttpCode(204)
  deleteZone(
    @CurrentUser() staff: AuthUser,
    @Param('code') courierCode: string,
    @Query() key: ZoneKeyDto,
    @Ip() ip: string,
  ) {
    return this.couriers.deleteZone(staff, courierCode, key, ip);
  }

  @Roles('support')
  @Get('pickups')
  pickups(@Query() q: PickupQuery) {
    return this.couriers.pickups(q);
  }
}
