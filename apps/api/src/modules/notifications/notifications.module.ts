import { Body, Controller, Delete, Get, HttpCode, Module, Param, Post } from '@nestjs/common';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { CurrentUser, type AuthUser } from '../identity/decorators.js';
import { NotificationEvents } from './notification.events.js';
import { NotificationService } from './notification.service.js';
import { senderProviders } from './senders.js';

class MarkReadDto extends createZodDto(
  z.object({ ids: z.union([z.array(z.uuid()).max(200), z.literal('all')]) }),
) {}
class PushTokenDto extends createZodDto(
  z.object({ token: z.string().min(10).max(4096), platform: z.enum(['android', 'ios', 'web']) }),
) {}

@ApiTags('notifications')
@Controller()
export class NotificationsController {
  constructor(private readonly notifications: NotificationService) {}

  @Get('notifications')
  list(@CurrentUser() user: AuthUser) {
    return this.notifications.list(user);
  }

  @Post('notifications/read')
  @HttpCode(204)
  read(@CurrentUser() user: AuthUser, @Body() dto: MarkReadDto) {
    return this.notifications.markRead(user, dto.ids);
  }

  @Post('push-tokens')
  @HttpCode(204)
  register(@CurrentUser() user: AuthUser, @Body() dto: PushTokenDto) {
    return this.notifications.registerToken(user, dto.token, dto.platform);
  }

  @Delete('push-tokens/:token')
  @HttpCode(204)
  remove(@CurrentUser() user: AuthUser, @Param('token') token: string) {
    return this.notifications.removeToken(user, token);
  }
}

@Module({
  controllers: [NotificationsController],
  providers: [...senderProviders, NotificationService, NotificationEvents],
  exports: [NotificationService],
})
export class NotificationsModule {}
