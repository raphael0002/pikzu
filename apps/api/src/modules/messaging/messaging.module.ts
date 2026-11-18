import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Module,
  Param,
  ParseUUIDPipe,
  Post,
  Query,
  Sse,
} from '@nestjs/common';
import { RouteConfig } from '@nestjs/platform-fastify';
import { ApiTags } from '@nestjs/swagger';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';
import { CurrentUser, type AuthUser } from '../identity/decorators.js';
import { TrustSafetyModule } from '../trust-safety/trust-safety.module.js';
import { ChatRealtime } from './chat-realtime.js';
import { ConversationService } from './conversation.service.js';
import { OfferService } from './offer.service.js';

class StartConversationDto extends createZodDto(z.object({ listingId: z.uuid() })) {}
class SendMessageDto extends createZodDto(
  z
    .object({
      body: z.string().trim().max(1000).default(''),
      clientId: z.uuid().optional(),
      /** Up to 4 photos the sender uploaded to their chat folder. */
      attachments: z.array(z.url()).max(4).default([]),
    })
    .refine((m) => m.body.length > 0 || m.attachments.length > 0, 'Write a message or add a photo'),
) {}
class ChatSettingsDto extends createZodDto(
  z.object({ archived: z.boolean().optional(), muted: z.boolean().optional() }),
) {}
class InboxQuery extends createZodDto(z.object({ archived: z.enum(['true', 'false']).optional() })) {}
class ReadDto extends createZodDto(z.object({ upTo: z.iso.datetime().optional() })) {}
class MessagesQuery extends createZodDto(z.object({ before: z.iso.datetime().optional() })) {}
class OfferDto extends createZodDto(
  z.object({
    listingIds: z
      .array(z.uuid())
      .min(1)
      .max(5)
      .refine((ids) => new Set(ids).size === ids.length, 'Duplicate listings'),
    amountPaisa: z.number().int().positive(),
  }),
) {}
class CounterDto extends createZodDto(z.object({ amountPaisa: z.number().int().positive() })) {}

@ApiTags('messaging')
@Controller()
export class MessagingController {
  constructor(
    private readonly conversations: ConversationService,
    private readonly offers: OfferService,
    private readonly realtime: ChatRealtime,
  ) {}

  @Post('conversations')
  start(@CurrentUser() user: AuthUser, @Body() dto: StartConversationDto) {
    return this.conversations.start(user, dto.listingId);
  }

  @Get('conversations')
  inbox(@CurrentUser() user: AuthUser, @Query() q: InboxQuery) {
    return this.conversations.inbox(user, q.archived === 'true');
  }

  @Post('conversations/:id/settings')
  @HttpCode(204)
  settings(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ChatSettingsDto,
  ) {
    return this.conversations.settings(user, id, dto);
  }

  /** Delete for me. */
  @Delete('conversations/:id')
  @HttpCode(204)
  clear(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.clear(user, id);
  }

  /** Unread messages across the inbox, for the tab badge. */
  @Get('conversations/unread-count')
  unreadCount(@CurrentUser() user: AuthUser) {
    return this.conversations.unreadTotal(user);
  }

  /** Read receipt: everything up to `upTo` (default: the latest message) has been seen. */
  @Post('conversations/:id/read')
  @HttpCode(200)
  read(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: ReadDto) {
    return this.conversations.markRead(user, id, dto.upTo);
  }

  /** The user is typing: the other side sees "typing…" for a few seconds. */
  @Post('conversations/:id/typing')
  @RouteConfig({ rateLimit: { max: 40, timeWindow: '1 minute' } })
  @HttpCode(204)
  typing(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.typing(user, id);
  }

  /** Delivery receipt for messages that arrived over the live stream. */
  @Post('conversations/:id/delivered')
  @HttpCode(200)
  delivered(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.conversations.delivered(user, id);
  }

  /** Server-Sent Events: new messages and offers for the signed-in user. */
  @Sse('conversations/stream')
  stream(@CurrentUser() user: AuthUser) {
    return this.realtime.stream(user.id);
  }

  @Get('conversations/:id/messages')
  messages(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Query() query: MessagesQuery,
  ) {
    return this.conversations.messages(user, id, query.before);
  }

  @Post('conversations/:id/messages')
  send(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: SendMessageDto) {
    return this.conversations.send(user, id, dto.body, dto.clientId, dto.attachments);
  }

  @Post('conversations/:id/offers')
  offer(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: OfferDto) {
    return this.offers.create(user, id, dto);
  }

  @Post('offers/:id/counter')
  @HttpCode(200)
  counter(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string, @Body() dto: CounterDto) {
    return this.offers.counter(user, id, dto.amountPaisa);
  }

  @Post('offers/:id/accept')
  @HttpCode(200)
  accept(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.offers.accept(user, id);
  }

  @Post('offers/:id/decline')
  @HttpCode(200)
  decline(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.offers.decline(user, id);
  }
}

@Module({
  imports: [TrustSafetyModule],
  controllers: [MessagingController],
  providers: [ChatRealtime, ConversationService, OfferService],
})
export class MessagingModule {}
