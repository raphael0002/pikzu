import { Body, Controller, Headers, HttpCode, Ip, Param, ParseUUIDPipe, Post } from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { CurrentUser, Public, Roles, type AuthUser } from '../identity/decorators.js';
import { CodRemittanceService } from './cod-remittance.service.js';
import { ShipmentService } from './shipment.service.js';

/** A courier code from the couriers table (validated against it in the service). */
const courier = z.string().regex(/^[a-z][a-z0-9_]{1,29}$/);

class ShipDto extends createZodDto(z.object({ weightKg: z.number().min(0.1).max(30).default(0.5) })) {}

class ManualBookingDto extends createZodDto(
  z.object({ orderId: z.uuid(), courier, courierRef: z.string().trim().min(3).max(60) }),
) {}

class ManualEventDto extends createZodDto(
  z.object({
    status: z.enum(['picked_up', 'in_transit', 'delivered', 'failed', 'returned', 'cancelled']),
    note: z.string().trim().max(300).optional(),
  }),
) {}

class RemittanceDto extends createZodDto(
  z.object({
    courier,
    reference: z.string().trim().min(3).max(80),
    receivedAt: z.iso.datetime({ offset: true }),
    items: z
      .array(
        z.object({
          orderNumber: z.string().regex(/^PZ\d+$/),
          collectedPaisa: z.number().int().positive(),
          deductionPaisa: z.number().int().min(0),
        }),
      )
      .min(1)
      .max(500),
  }),
) {}

@ApiTags('logistics')
@Controller()
export class ShippingController {
  constructor(
    private readonly shipments: ShipmentService,
    private readonly remittances: CodRemittanceService,
  ) {}

  /** Seller: item packed, book the courier pickup. */
  @Post('orders/:id/ship')
  @HttpCode(200)
  ship(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ShipDto) {
    return this.shipments.book(user, id, dto.weightKg);
  }

  @ApiExcludeEndpoint()
  @Public()
  @Post('logistics/webhooks/:courier')
  @HttpCode(200)
  webhook(
    @Param('courier') courierParam: string,
    @Headers() headers: Record<string, string | string[] | undefined>,
    @Body() body: unknown,
  ) {
    const parsed = courier.safeParse(courierParam);
    if (!parsed.success) return { applied: 0 };
    return this.shipments.handleWebhook(parsed.data, headers, body);
  }

  @Roles('support')
  @Post('admin/shipments/book-manual')
  @HttpCode(200)
  bookManually(@CurrentUser() staff: AuthUser, @Body() dto: ManualBookingDto, @Ip() ip: string) {
    return this.shipments.bookManually(staff, dto.orderId, dto.courier, dto.courierRef, ip);
  }

  @Roles('support')
  @Post('admin/shipments/:orderId/events')
  @HttpCode(200)
  manualEvent(
    @CurrentUser() staff: AuthUser,
    @Param('orderId', ParseUUIDPipe) orderId: string,
    @Body() dto: ManualEventDto,
    @Ip() ip: string,
  ) {
    return this.shipments.manualEvent(staff, orderId, dto.status, dto.note, ip);
  }

  @Roles('finance')
  @Post('admin/cod-remittances')
  recordRemittance(@CurrentUser() staff: AuthUser, @Body() dto: RemittanceDto, @Ip() ip: string) {
    return this.remittances.record(staff, { ...dto, receivedAt: new Date(dto.receivedAt) }, ip);
  }
}
