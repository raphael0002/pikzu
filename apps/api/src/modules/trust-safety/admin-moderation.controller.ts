import { Body, Controller, Get, HttpCode, Ip, Param, ParseUUIDPipe, Post, Query } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { pageQuery, statusOrAll } from '../../platform/http/paging.js';
import { CurrentUser, Roles, type AuthUser } from '../identity/decorators.js';
import { MODERATION_STATUSES, ModerationService } from './moderation.service.js';

class ModerationQueueQuery extends createZodDto(
  pageQuery(['createdAt'] as const).extend({ status: statusOrAll(MODERATION_STATUSES) }),
) {}

class ModerationDecisionDto extends createZodDto(
  z.object({
    decision: z.enum(['approve', 'reject']),
    note: z.string().trim().max(500).optional(),
    imeiResult: z.enum(['clear', 'blocked']).optional(),
  }),
) {}

@ApiTags('admin')
@Roles('moderator')
@Controller('admin/moderation')
export class AdminModerationController {
  constructor(private readonly moderation: ModerationService) {}

  @Get()
  queue(@Query() query: ModerationQueueQuery) {
    return this.moderation.list(query);
  }

  @Post(':id/decision')
  @HttpCode(200)
  decide(
    @CurrentUser() staff: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ModerationDecisionDto,
    @Ip() ip: string,
  ) {
    return this.moderation.decide(staff, id, dto, ip);
  }
}
