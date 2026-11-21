import {
  Body,
  Controller,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Put,
  Query,
  Res,
} from '@nestjs/common';
import { ApiExcludeEndpoint, ApiTags } from '@nestjs/swagger';
import type { FastifyReply } from 'fastify';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { pageQuery, statusOrAll } from '../../platform/http/paging.js';
import { CurrentUser, Public, Roles, type AuthUser } from '../identity/decorators.js';
import { PaymentService } from './payment.service.js';
import { PAYOUT_STATUSES, PayoutService } from './payout.service.js';
import { REFUND_STATUSES, RefundService } from './refund.service.js';

/** Where the payer's browser goes after the wallet: the web order page or the Android app. */
export const returnTo = z.enum(['web', 'app']).default('web');

class InitiatePaymentDto extends createZodDto(
  z.object({ orderId: z.uuid(), gateway: z.enum(['esewa', 'khalti', 'connectips']), returnTo }),
) {}

class PayoutMethodDto extends createZodDto(
  z
    .object({
      method: z.enum(['esewa', 'khalti', 'bank']),
      accountName: z.string().trim().min(2).max(80),
      accountNumber: z
        .string()
        .trim()
        .regex(/^[0-9]{6,20}$/, 'Digits only'),
      bankName: z.string().trim().min(2).max(80).optional(),
    })
    .refine((d) => d.method !== 'bank' || Boolean(d.bankName), {
      message: 'Bank name is required',
      path: ['bankName'],
    }),
) {}

class GatewayRefDto extends createZodDto(z.object({ gatewayRef: z.string().trim().min(3).max(120) })) {}
class FailureDto extends createZodDto(z.object({ reason: z.string().trim().min(3).max(300) })) {}
const moneySorts = ['createdAt', 'amountPaisa'] as const;
class PayoutListQuery extends createZodDto(
  pageQuery(moneySorts).extend({ status: statusOrAll(PAYOUT_STATUSES) }),
) {}
class RefundListQuery extends createZodDto(
  pageQuery(moneySorts).extend({ status: statusOrAll(REFUND_STATUSES) }),
) {}

@ApiTags('payments')
@Controller()
export class PaymentsController {
  constructor(
    private readonly payments: PaymentService,
    private readonly payouts: PayoutService,
    private readonly refunds: RefundService,
  ) {}

  /** Starts a wallet payment: returns a form to auto-submit or a URL to open. */
  @Post('payments/initiate')
  initiate(@CurrentUser() user: AuthUser, @Body() dto: InitiatePaymentDto) {
    return this.payments.initiate(user, dto);
  }

  /** Signed wallet hand-off page for the Android app's Custom Tab. */
  @ApiExcludeEndpoint()
  @Public()
  @Get('payments/launch')
  async launch(@Query('t') token: string | undefined, @Res() reply: FastifyReply) {
    const page = await this.payments.launchPage(token ?? '');
    if (page.status === 302) return reply.redirect(page.location, 302);
    if (page.status !== 200) {
      return reply
        .status(page.status)
        .type('application/problem+json')
        .send({ type: 'about:blank', title: 'Payment link is invalid or expired', status: page.status });
    }
    return reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('cache-control', 'no-store')
      .header(
        'content-security-policy',
        `default-src 'none'; script-src 'nonce-${page.nonce}'; style-src 'unsafe-inline'; form-action https:`,
      )
      .send(page.html);
  }

  // Gateway redirects land here; we verify server-to-server, then send the browser on.
  @ApiExcludeEndpoint()
  @Public()
  @Get('payments/esewa/callback')
  async esewaCallback(@Query('data') data: string | undefined, @Res() reply: FastifyReply) {
    return reply.redirect(await this.payments.esewaCallback(data), 302);
  }

  @ApiExcludeEndpoint()
  @Public()
  @Get('payments/esewa/failure')
  async esewaFailure(@Query('attempt') attempt: string | undefined, @Res() reply: FastifyReply) {
    const id = attempt && z.uuid().safeParse(attempt).success ? attempt : undefined;
    return reply.redirect(await this.payments.esewaFailure(id), 302);
  }

  @ApiExcludeEndpoint()
  @Public()
  @Get('payments/khalti/callback')
  async khaltiCallback(@Query('pidx') pidx: string | undefined, @Res() reply: FastifyReply) {
    return reply.redirect(await this.payments.khaltiCallback(pidx), 302);
  }

  @ApiExcludeEndpoint()
  @Public()
  @Get('payments/connectips/callback')
  async connectIpsCallback(@Query('TXNID') txnId: string | undefined, @Res() reply: FastifyReply) {
    return reply.redirect(await this.payments.connectIpsCallback(txnId), 302);
  }

  // ---- seller earnings + payout method ------------------------------------------
  @Get('sellers/me/earnings')
  earnings(@CurrentUser() user: AuthUser) {
    return this.payouts.earnings(user);
  }

  @Get('sellers/me/payout-method')
  payoutMethod(@CurrentUser() user: AuthUser) {
    return this.payouts.getMethod(user);
  }

  @Put('sellers/me/payout-method')
  setPayoutMethod(@CurrentUser() user: AuthUser, @Body() dto: PayoutMethodDto) {
    return this.payouts.setMethod(user, dto);
  }

  // ---- finance -----------------------------------------------------------------
  @Roles('finance')
  @Get('admin/payouts')
  listPayouts(@Query() query: PayoutListQuery) {
    return this.payouts.list(query);
  }

  @Roles('finance')
  @Post('admin/payouts/:id/paid')
  @HttpCode(200)
  payoutPaid(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GatewayRefDto,
    @Ip() ip: string,
  ) {
    return this.payouts.markPaid(staff, id, dto.gatewayRef, ip);
  }

  @Roles('finance')
  @Post('admin/payouts/:id/failed')
  @HttpCode(200)
  payoutFailed(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FailureDto,
    @Ip() ip: string,
  ) {
    return this.payouts.markFailed(staff, id, dto.reason, ip);
  }

  @Roles('finance', 'support')
  @Get('admin/refunds')
  listRefunds(@Query() query: RefundListQuery) {
    return this.refunds.list(query);
  }

  @Roles('finance')
  @Post('admin/refunds/:id/complete')
  @HttpCode(200)
  refundComplete(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GatewayRefDto,
    @Ip() ip: string,
  ) {
    return this.refunds.complete(staff, id, dto.gatewayRef, ip);
  }

  @Roles('finance')
  @Post('admin/refunds/:id/failed')
  @HttpCode(200)
  refundFailed(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: FailureDto,
    @Ip() ip: string,
  ) {
    return this.refunds.fail(staff, id, dto.reason, ip);
  }
}
