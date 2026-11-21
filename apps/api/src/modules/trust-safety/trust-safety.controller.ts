import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { pageQuery, statusOrAll } from '../../platform/http/paging.js';
import { CurrentUser, Roles, type AuthUser } from '../identity/decorators.js';
import { BlockService } from './block.service.js';
import { DISPUTE_STATUSES, DisputeService } from './dispute.service.js';
import { KYC_STATUSES, KycService } from './kyc.service.js';
import { ModerationService } from './moderation.service.js';
import { REPORT_STATUSES, ReportService } from './report.service.js';

class OpenDisputeDto extends createZodDto(
  z.object({
    description: z.string().trim().min(10).max(1000),
    evidenceMediaIds: z.array(z.uuid()).min(1, 'An uncut unboxing video is required').max(5),
  }),
) {}
class DisputeResponseDto extends createZodDto(z.object({ message: z.string().trim().min(5).max(1000) })) {}
class DisputeDecisionDto extends createZodDto(
  z.object({ outcome: z.enum(['refund', 'release']), note: z.string().trim().min(5).max(1000) }),
) {}

class KycUploadDto extends createZodDto(
  z.object({ contentType: z.enum(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']) }),
) {}
class KycSubmitDto extends createZodDto(
  z.object({
    legalName: z.string().trim().min(3).max(100),
    idType: z.enum(['citizenship', 'national_id', 'passport', 'driving_license']),
    idNumber: z.string().trim().min(4).max(30),
    documentKeys: z.array(z.string().max(200)).min(1).max(4),
  }),
) {}
class KycDecisionDto extends createZodDto(
  z.object({ decision: z.enum(['approve', 'reject']), note: z.string().trim().max(500).optional() }),
) {}

class ReportDto extends createZodDto(
  z.object({
    targetType: z.enum(['listing', 'seller', 'user', 'message']),
    targetId: z.uuid(),
    reason: z.enum(['counterfeit', 'prohibited', 'scam', 'harassment', 'misleading', 'other']),
    details: z.string().trim().max(500).optional(),
  }),
) {}
class ResolveReportDto extends createZodDto(
  z.object({
    action: z.enum(['dismiss', 'remove_listing', 'suspend_seller', 'ban_user']),
    note: z.string().trim().min(3).max(500),
  }),
) {}
class DisputeListQuery extends createZodDto(
  pageQuery(['createdAt', 'deadlineAt'] as const).extend({ status: statusOrAll(DISPUTE_STATUSES) }),
) {}
class KycListQuery extends createZodDto(
  pageQuery(['createdAt'] as const).extend({ status: statusOrAll(KYC_STATUSES) }),
) {}
class ReportListQuery extends createZodDto(
  pageQuery(['createdAt'] as const).extend({
    status: statusOrAll(REPORT_STATUSES),
    targetType: z.enum(['listing', 'seller', 'user', 'message']).optional(),
  }),
) {}
class BlockDto extends createZodDto(z.object({ userId: z.uuid() })) {}

@ApiTags('trust-safety')
@Controller()
export class TrustSafetyController {
  constructor(
    private readonly disputes: DisputeService,
    private readonly kyc: KycService,
    private readonly reports: ReportService,
    private readonly blocks: BlockService,
    private readonly moderation: ModerationService,
  ) {}

  // ---- disputes ----------------------------------------------------------------
  @Post('orders/:id/dispute')
  openDispute(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) orderId: string,
    @Body() dto: OpenDisputeDto,
  ) {
    return this.disputes.open(user, orderId, dto);
  }

  @Get('disputes/:id')
  dispute(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.disputes.view(id, user);
  }

  @Post('disputes/:id/response')
  @HttpCode(200)
  respond(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DisputeResponseDto,
  ) {
    return this.disputes.respond(user, id, dto.message);
  }

  @Roles('support')
  @Get('admin/disputes')
  disputeQueue(@Query() query: DisputeListQuery) {
    return this.disputes.list(query);
  }

  @Roles('support')
  @Post('admin/disputes/:id/decision')
  @HttpCode(200)
  decideDispute(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: DisputeDecisionDto,
    @Ip() ip: string,
  ) {
    return this.disputes.decide(staff, id, dto.outcome, dto.note, ip);
  }

  // ---- KYC ---------------------------------------------------------------------
  @Post('kyc/uploads')
  kycUpload(@CurrentUser() user: AuthUser, @Body() dto: KycUploadDto) {
    return this.kyc.uploadUrl(user, dto.contentType);
  }

  @Post('kyc')
  submitKyc(@CurrentUser() user: AuthUser, @Body() dto: KycSubmitDto) {
    return this.kyc.submit(user, dto);
  }

  @Get('kyc')
  kycStatus(@CurrentUser() user: AuthUser) {
    return this.kyc.status(user);
  }

  @Roles('support')
  @Get('admin/kyc')
  kycQueue(@Query() query: KycListQuery) {
    return this.kyc.list(query);
  }

  @Roles('support')
  @Post('admin/kyc/:id/decision')
  @HttpCode(200)
  decideKyc(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: KycDecisionDto,
    @Ip() ip: string,
  ) {
    return this.kyc.decide(staff, id, dto.decision, dto.note, ip);
  }

  // ---- reports & blocks ------------------------------------------------------------
  @Post('reports')
  report(@CurrentUser() user: AuthUser, @Body() dto: ReportDto) {
    return this.reports.create(user, dto);
  }

  @Roles('moderator')
  @Get('admin/reports')
  reportQueue(@Query() query: ReportListQuery) {
    return this.reports.list(query);
  }

  @Roles('moderator')
  @Post('admin/reports/:id/resolve')
  @HttpCode(200)
  resolveReport(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ResolveReportDto,
    @Ip() ip: string,
  ) {
    return this.reports.resolve(staff, id, dto.action, dto.note, ip);
  }

  @Get('blocks')
  listBlocks(@CurrentUser() user: AuthUser) {
    return this.blocks.list(user);
  }

  @Post('blocks')
  @HttpCode(204)
  block(@CurrentUser() user: AuthUser, @Body() dto: BlockDto) {
    return this.blocks.block(user, dto.userId);
  }

  @Delete('blocks/:userId')
  @HttpCode(204)
  unblock(@CurrentUser() user: AuthUser, @Param('userId', ParseUUIDPipe) userId: string) {
    return this.blocks.unblock(user, userId);
  }

  /** IMEI checks pending against NTA's MDMS registry (checked by hand until an API exists). */
  @Roles('moderator')
  @Get('admin/imei-checks')
  imeiQueue() {
    return this.moderation
      .queue({ status: 'pending' })
      .then((cases) => cases.filter((c) => c.source === 'imei'));
  }
}
