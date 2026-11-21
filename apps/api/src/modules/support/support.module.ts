import { Body, Controller, Get, Ip, Module, Param, ParseUUIDPipe, Patch, Post, Query } from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { pageFields } from '../../platform/http/paging.js';
import { CurrentUser, Roles, type AuthUser } from '../identity/decorators.js';
import { NotificationsModule } from '../notifications/notifications.module.js';
import { SupportService, TICKET_CATEGORIES } from './support.service.js';

const body = z.string().trim().min(2).max(4000);
const attachments = z.array(z.url().max(500)).max(4).optional();

class OpenTicketDto extends createZodDto(
  z.object({
    subject: z.string().trim().min(3).max(120),
    category: z.enum(TICKET_CATEGORIES),
    body,
    orderId: z.uuid().optional(),
    attachments,
  }),
) {}

class ReplyDto extends createZodDto(z.object({ body, attachments })) {}

class StaffReplyDto extends createZodDto(
  z.object({
    body,
    /** Staff-only note: the customer never sees it. */
    internal: z.boolean().default(false),
    status: z.enum(['open', 'waiting_on_user', 'resolved']).optional(),
  }),
) {}

class UpdateTicketDto extends createZodDto(
  z
    .object({
      status: z.enum(['open', 'waiting_on_user', 'resolved', 'closed']).optional(),
      priority: z.enum(['normal', 'high', 'urgent']).optional(),
      assigneeUserId: z.string().min(1).max(64).nullable().optional(),
    })
    .refine((v) => Object.keys(v).length > 0, 'Nothing to change'),
) {}

class QueueQueryDto extends createZodDto(
  z.object({
    ...pageFields,
    view: z.enum(['mine', 'unassigned', 'waiting', 'all', 'done']).default('all'),
  }),
) {}

@ApiTags('support')
@Controller()
export class SupportController {
  constructor(private readonly support: SupportService) {}

  // ---- customers -------------------------------------------------------------------------
  @Post('support/tickets')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 hour' } })
  open(@CurrentUser() user: AuthUser, @Body() dto: OpenTicketDto) {
    return this.support.open(user, dto);
  }

  @Get('support/tickets')
  list(@CurrentUser() user: AuthUser) {
    return this.support.list(user);
  }

  @Get('support/tickets/:id')
  ticket(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.support.mine(user, id);
  }

  @Post('support/tickets/:id/messages')
  @RouteConfig({ rateLimit: { max: 6, timeWindow: '1 minute' } })
  reply(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReplyDto) {
    return this.support.reply(user, id, dto.body, dto.attachments);
  }

  @Post('support/tickets/:id/close')
  close(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.support.close(user, id);
  }

  // ---- staff -----------------------------------------------------------------------------
  @Roles('support')
  @Get('admin/support/tickets')
  queue(@CurrentUser() staff: AuthUser, @Query() query: QueueQueryDto) {
    return this.support.queue(staff, query);
  }

  @Roles('support')
  @Get('admin/support/stats')
  stats(@CurrentUser() staff: AuthUser) {
    return this.support.stats(staff);
  }

  @Roles('support')
  @Get('admin/support/agents')
  agents() {
    return this.support.agents();
  }

  @Roles('support')
  @Get('admin/support/tickets/:id')
  detail(@CurrentUser() staff: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.support.detail(id, staff);
  }

  @Roles('support')
  @Post('admin/support/tickets/:id/messages')
  staffReply(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: StaffReplyDto,
    @Ip() ip: string,
  ) {
    return this.support.staffReply(staff, id, dto.body, dto.internal, dto.status, ip);
  }

  @Roles('support')
  @Patch('admin/support/tickets/:id')
  update(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateTicketDto,
    @Ip() ip: string,
  ) {
    return this.support.update(staff, id, dto, ip);
  }
}

@Module({
  imports: [NotificationsModule],
  controllers: [SupportController],
  providers: [SupportService],
})
export class SupportModule {}
