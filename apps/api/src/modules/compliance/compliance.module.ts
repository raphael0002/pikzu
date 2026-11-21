import {
  Body,
  ConflictException,
  Controller,
  Get,
  HttpCode,
  Injectable,
  Ip,
  Module,
  NotFoundException,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Res,
} from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { DEFAULT_FEE_POLICY } from '@pikzu/contracts';
import { GrievanceStatus, PrismaClient, type Prisma } from '@pikzu/db';
import type { FastifyReply } from 'fastify';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { AuditService } from '../../platform/audit/audit.service.js';
import { ilike, pageQuery, sortBy, statusOrAll, tally } from '../../platform/http/paging.js';
import { AppConfig } from '../../platform/config/config.module.js';
import { CurrentUser, Public, Roles, type AuthUser } from '../identity/decorators.js';
import { NotificationService } from '../notifications/notification.service.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { InvoiceService } from './invoice.service.js';

/** ICT minimum standards: a recorded response to every grievance within 15 days. */
const GRIEVANCE_RESPONSE_DAYS = 15;

class GrievanceDto extends createZodDto(
  z.object({
    category: z.enum(['order', 'refund', 'payment', 'delivery', 'account', 'privacy', 'other']),
    description: z.string().trim().min(10).max(2000),
    orderId: z.uuid().optional(),
  }),
) {}
const GRIEVANCE_STATUSES = Object.values(GrievanceStatus);
class GrievanceListQuery extends createZodDto(
  pageQuery(['createdAt', 'dueAt'] as const).extend({ status: statusOrAll(GRIEVANCE_STATUSES) }),
) {}
class GrievanceResponseDto extends createZodDto(z.object({ response: z.string().trim().min(5).max(2000) })) {}

@Injectable()
export class GrievanceService {
  constructor(
    private readonly db: PrismaClient,
    private readonly notifications: NotificationService,
    private readonly audit: AuditService,
  ) {}

  async create(user: AuthUser, dto: GrievanceDto) {
    if (dto.orderId) {
      const order = await this.db.order.findFirst({
        where: { id: dto.orderId, OR: [{ buyerUserId: user.id }, { seller: { userId: user.id } }] },
        select: { id: true },
      });
      if (!order) throw new NotFoundException({ message: 'Order not found', code: 'ORDER_NOT_FOUND' });
    }
    const grievance = await this.db.grievance.create({
      data: {
        userId: user.id,
        orderId: dto.orderId ?? null,
        category: dto.category,
        description: dto.description,
        dueAt: new Date(Date.now() + GRIEVANCE_RESPONSE_DAYS * 86_400_000),
      },
    });
    return { id: grievance.id, status: grievance.status, dueAt: grievance.dueAt };
  }

  mine(user: AuthUser) {
    return this.db.grievance.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        category: true,
        description: true,
        status: true,
        dueAt: true,
        response: true,
        respondedAt: true,
        createdAt: true,
      },
    });
  }

  /** Default: open grievances, nearest due first. `q` matches the category, description or order id. */
  async queue(q: GrievanceListQuery) {
    const term = q.q?.trim();
    const isUuid = !!term && z.uuid().safeParse(term).success;
    const base: Prisma.GrievanceWhereInput = term
      ? {
          OR: [
            { category: ilike(term) },
            { description: ilike(term) },
            ...(isUuid ? [{ orderId: term }, { id: term }] : []),
          ],
        }
      : {};
    const where: Prisma.GrievanceWhereInput = {
      ...base,
      ...(q.status === 'all' ? {} : { status: q.status ?? 'open' }),
    };
    const [rows, total, groups] = await Promise.all([
      this.db.grievance.findMany({
        where,
        orderBy: q.sort ? [sortBy(q.sort, q.dir), { id: q.dir }] : [{ dueAt: 'asc' }, { id: 'asc' }],
        take: q.limit,
        skip: q.offset,
      }),
      this.db.grievance.count({ where }),
      this.db.grievance.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    const now = Date.now();
    return {
      total,
      items: rows.map((g) => ({ ...g, overdue: g.status === 'open' && g.dueAt.getTime() < now })),
      counts: tally(groups, 'status', GRIEVANCE_STATUSES),
    };
  }

  async respond(staff: AuthUser, id: string, response: string, ip?: string) {
    const grievance = await this.db.grievance.findUnique({ where: { id } });
    if (!grievance) throw new NotFoundException();
    if (grievance.status !== 'open')
      throw new ConflictException({ message: 'Already answered', code: 'GRIEVANCE_ANSWERED' });
    const updated = await this.db.grievance.update({
      where: { id },
      data: { status: 'responded', response, respondedByUserId: staff.id, respondedAt: new Date() },
    });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'grievance.respond',
      targetType: 'grievance',
      targetId: id,
      ...(ip ? { ip } : {}),
    });
    await this.notifications.notify(grievance.userId, {
      type: 'grievance.responded',
      title: 'We responded to your complaint',
      body: response.slice(0, 140),
      data: { grievanceId: id },
    });
    return { id: updated.id, status: updated.status };
  }
}

@ApiTags('compliance')
@Controller()
export class ComplianceController {
  constructor(
    private readonly invoices: InvoiceService,
    private readonly grievances: GrievanceService,
    private readonly config: AppConfig,
  ) {}

  /** Business disclosure shown in the app footer and on the web (E-commerce Act). */
  @Public()
  @Get('platform')
  platform() {
    const env = this.config.env;
    return {
      legalName: env.COMPANY_LEGAL_NAME,
      address: env.COMPANY_ADDRESS,
      panVat: env.COMPANY_PAN_VAT,
      ecomListingNo: env.DOCSCP_LISTING_NO,
      support: {
        officer: env.SUPPORT_OFFICER,
        email: env.SUPPORT_EMAIL,
        phone: env.SUPPORT_PHONE ?? null,
        responseDays: GRIEVANCE_RESPONSE_DAYS,
      },
      buyerProtection: {
        basePaisa: DEFAULT_FEE_POLICY.basePaisa,
        lowRateBps: DEFAULT_FEE_POLICY.lowRateBps,
        tierBreakPaisa: DEFAULT_FEE_POLICY.tierBreakPaisa,
        highRateBps: DEFAULT_FEE_POLICY.highRateBps,
        feeCapPaisa: DEFAULT_FEE_POLICY.capPaisa,
        claimWindowHours: { fashion: 24, books: 24, electronics: 48 },
        refundDays: 7,
      },
    };
  }

  @Get('orders/:id/invoice')
  invoice(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.invoices.forOrder(user, id);
  }

  @Get('orders/:id/invoice.html')
  async invoiceHtml(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Res() reply: FastifyReply,
  ) {
    const html = await this.invoices.html(user, id);
    return reply
      .header('content-type', 'text/html; charset=utf-8')
      .header('content-security-policy', "default-src 'none'; style-src 'unsafe-inline'")
      .send(html);
  }

  @Post('grievances')
  createGrievance(@CurrentUser() user: AuthUser, @Body() dto: GrievanceDto) {
    return this.grievances.create(user, dto);
  }

  @Get('grievances')
  myGrievances(@CurrentUser() user: AuthUser) {
    return this.grievances.mine(user);
  }

  @Roles('support')
  @Get('admin/grievances')
  grievanceQueue(@Query() query: GrievanceListQuery) {
    return this.grievances.queue(query);
  }

  @Roles('support')
  @Post('admin/grievances/:id/respond')
  @HttpCode(200)
  respond(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: GrievanceResponseDto,
    @Ip() ip: string,
  ) {
    return this.grievances.respond(staff, id, dto.response, ip);
  }
}

@Module({
  imports: [NotificationsModule],
  controllers: [ComplianceController],
  providers: [InvoiceService, GrievanceService],
})
export class ComplianceModule {}
