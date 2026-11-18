import { CloudinaryImages } from '../../platform/storage/cloudinary-images.js';
import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { Prisma, PrismaClient, type Conversation, type MessageKind, type TxClient } from '@pikzu/db';
import { Redis } from 'ioredis';
import { Outbox } from '../../platform/outbox/outbox.js';
import { StorageService } from '../../platform/storage/storage.service.js';
import type { AuthUser } from '../identity/decorators.js';
import { BlockService } from '../trust-safety/block.service.js';
import { maskContactDetails } from '../trust-safety/contact-masking.js';
import { priceNow } from '../catalog/deals.js';
import { ChatRealtime } from './chat-realtime.js';

/** Accounts younger than this are limited to NEW_ACCOUNT_MESSAGES_PER_HOUR. */
const NEW_ACCOUNT_DAYS = 7;
const NEW_ACCOUNT_MESSAGES_PER_HOUR = 30;
const PAGE = 50;

const MESSAGE_SELECT = {
  id: true,
  senderUserId: true,
  kind: true,
  body: true,
  wasMasked: true,
  attachments: true,
  offerId: true,
  clientId: true,
  createdAt: true,
} as const;

/**
 * Receipt columns per side. Fixed identifiers only (never user input), so Prisma.raw is safe here.
 * Pointers mean "everything at or before this time"; messages compare at millisecond precision
 * because clients only ever see millisecond timestamps.
 */
const RECEIPTS = {
  buyer: { read: Prisma.raw('buyer_last_read_at'), delivered: Prisma.raw('buyer_last_delivered_at') },
  seller: { read: Prisma.raw('seller_last_read_at'), delivered: Prisma.raw('seller_last_delivered_at') },
} as const;

export type ConversationWithParties = Conversation & { seller: { userId: string } };

@Injectable()
export class ConversationService {
  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
    private readonly outbox: Outbox,
    private readonly blocks: BlockService,
    private readonly realtime: ChatRealtime,
    private readonly storage: StorageService,
    private readonly images: CloudinaryImages,
  ) {}

  /** Buyer opens (or reopens) the chat for a listing. */
  async start(buyer: AuthUser, listingId: string) {
    const listing = await this.db.listing.findFirst({
      where: { id: listingId, status: { in: ['active', 'reserved'] } },
      select: { id: true, sellerId: true, seller: { select: { userId: true } } },
    });
    if (!listing) throw new NotFoundException();
    if (listing.seller.userId === buyer.id) {
      throw new UnprocessableEntityException({ message: "You can't message yourself", code: 'OWN_LISTING' });
    }
    if (await this.blocks.between(buyer.id, listing.seller.userId)) {
      throw new ForbiddenException({ message: 'You cannot message this shop', code: 'BLOCKED' });
    }
    const conversation = await this.db.conversation.upsert({
      where: { listingId_buyerUserId: { listingId, buyerUserId: buyer.id } },
      create: { listingId, buyerUserId: buyer.id, sellerId: listing.sellerId },
      update: {},
    });
    return { id: conversation.id, listingId, createdAt: conversation.createdAt };
  }

  async inbox(user: AuthUser, archived = false) {
    const seller = await this.db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
    // Loading the inbox puts every message on this device: mark them delivered.
    await this.markDelivered(user.id, seller?.id);
    const conversations = await this.db.conversation.findMany({
      where: {
        OR: [
          { buyerUserId: user.id, buyerArchived: archived },
          ...(seller ? [{ sellerId: seller.id, sellerArchived: archived }] : []),
        ],
      },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
      include: {
        listing: {
          select: {
            id: true,
            title: true,
            pricePaisa: true,
            salePricePaisa: true,
            saleEndsAt: true,
            status: true,
            mediaAsset: { select: { posterKey: true } },
          },
        },
        buyer: { select: { name: true } },
        seller: { select: { handle: true, displayName: true, userId: true } },
        messages: {
          orderBy: { createdAt: 'desc' },
          take: 1,
          select: {
            id: true,
            body: true,
            kind: true,
            senderUserId: true,
            attachments: true,
            createdAt: true,
          },
        },
      },
    });
    const unread = await this.unreadCounts(user.id, seller?.id);
    const side = (c: (typeof conversations)[number]) =>
      c.buyerUserId === user.id
        ? { archived: c.buyerArchived, muted: c.buyerMuted, clearedAt: c.buyerClearedAt }
        : { archived: c.sellerArchived, muted: c.sellerMuted, clearedAt: c.sellerClearedAt };
    // Deleted for me: hidden until a newer message arrives.
    const visible = conversations.filter((c) => {
      const cleared = side(c).clearedAt;
      return !cleared || c.lastMessageAt > cleared;
    });
    return visible.map((c) => ({
      id: c.id,
      role: c.buyerUserId === user.id ? 'buyer' : 'seller',
      listing: {
        id: c.listing.id,
        title: c.listing.title,
        // What it costs now (the sale price while a sale runs).
        pricePaisa: priceNow(c.listing),
        status: c.listing.status,
        poster: c.listing.mediaAsset?.posterKey
          ? this.storage.publicUrl(c.listing.mediaAsset.posterKey)
          : null,
      },
      counterpart:
        c.buyerUserId === user.id
          ? { name: c.seller.displayName, handle: c.seller.handle }
          : { name: c.buyer.name.split(' ')[0] },
      lastMessage: c.messages[0] ?? null,
      lastMessageAt: c.lastMessageAt,
      archived: side(c).archived,
      muted: side(c).muted,
      /** For block / report from the chat. */
      counterpartUserId: c.buyerUserId === user.id ? c.seller.userId : c.buyerUserId,
      unreadCount: unread.get(c.id) ?? 0,
      ...this.counterpartReceipts(c, user.id),
    }));
  }

  /** Total unread messages across the inbox (tab badge). */
  async unreadTotal(user: AuthUser) {
    const seller = await this.db.seller.findUnique({ where: { userId: user.id }, select: { id: true } });
    let count = 0;
    for (const n of (await this.unreadCounts(user.id, seller?.id)).values()) count += n;
    return { count };
  }

  private async unreadCounts(userId: string, sellerId: string | undefined): Promise<Map<string, number>> {
    const rows = await this.db.$queryRaw<{ id: string; n: number }[]>`
      SELECT c.id::text AS id, count(m.id)::int AS n
      FROM conversations c
      JOIN messages m ON m.conversation_id = c.id AND m.sender_user_id <> ${userId}
      WHERE (c.buyer_user_id = ${userId} OR c.seller_id = ${sellerId ?? null}::uuid)
        AND date_trunc('milliseconds', m.created_at) > COALESCE(
          CASE WHEN c.buyer_user_id = ${userId} THEN c.buyer_last_read_at ELSE c.seller_last_read_at END,
          '-infinity'::timestamptz)
      GROUP BY c.id`;
    return new Map(rows.map((r) => [r.id, r.n]));
  }

  /** What the other side has received and read (drives the sender's ticks). */
  private counterpartReceipts(c: Conversation, userId: string) {
    const buyer = c.buyerUserId === userId;
    return {
      counterpartReadAt: buyer ? c.sellerLastReadAt : c.buyerLastReadAt,
      counterpartDeliveredAt: buyer ? c.sellerLastDeliveredAt : c.buyerLastDeliveredAt,
    };
  }

  /**
   * Marks everything up to each conversation's latest message as delivered to [userId] (all of
   * their conversations, or one), and tells each sender live. Only pointers that move are touched.
   */
  async markDelivered(userId: string, sellerId: string | undefined, conversationId?: string): Promise<void> {
    const only = conversationId ? Prisma.sql`AND c.id = ${conversationId}::uuid` : Prisma.empty;
    const asBuyer = await this.db.$queryRaw<{ id: string; other: string; at: Date }[]>`
      UPDATE conversations c SET buyer_last_delivered_at = c.last_message_at
      FROM sellers s
      WHERE s.id = c.seller_id AND c.buyer_user_id = ${userId} ${only}
        AND (c.buyer_last_delivered_at IS NULL OR c.buyer_last_delivered_at < c.last_message_at)
      RETURNING c.id::text AS id, s.user_id AS other, c.buyer_last_delivered_at AS at`;
    const asSeller = sellerId
      ? await this.db.$queryRaw<{ id: string; other: string; at: Date }[]>`
          UPDATE conversations c SET seller_last_delivered_at = c.last_message_at
          WHERE c.seller_id = ${sellerId}::uuid ${only}
            AND (c.seller_last_delivered_at IS NULL OR c.seller_last_delivered_at < c.last_message_at)
          RETURNING c.id::text AS id, c.buyer_user_id AS other, c.seller_last_delivered_at AS at`
      : [];
    for (const row of [...asBuyer, ...asSeller]) {
      void this.realtime.publish(row.other, {
        type: 'delivered',
        conversationId: row.id,
        payload: { at: row.at },
      });
    }
  }

  /** Explicit delivery ack (a message arrived over the live stream while the app was open). */
  async delivered(user: AuthUser, conversationId: string) {
    const conversation = await this.participant(user, conversationId);
    const sellerId = conversation.buyerUserId === user.id ? undefined : conversation.sellerId;
    await this.markDelivered(user.id, sellerId, conversationId);
    return { ok: true };
  }

  /** "typing…": relayed live to the other side, never stored. */
  async typing(user: AuthUser, conversationId: string): Promise<void> {
    const conversation = await this.participant(user, conversationId);
    await this.realtime.publish(this.counterpart(conversation, user.id), {
      type: 'typing',
      conversationId,
      payload: {},
    });
  }

  /**
   * The reader saw everything up to [upTo] (default: the latest message). Never moves backwards,
   * never past the latest message, and reading implies delivery. The sender is told live.
   */
  async markRead(user: AuthUser, conversationId: string, upTo?: string) {
    const conversation = await this.participant(user, conversationId);
    const side = conversation.buyerUserId === user.id ? RECEIPTS.buyer : RECEIPTS.seller;
    const at = upTo ? new Date(upTo) : null;
    const [row] = await this.db.$queryRaw<{ read: Date | null }[]>`
      UPDATE conversations SET
        ${side.read} = GREATEST(COALESCE(${side.read}, '-infinity'::timestamptz), LEAST(COALESCE(${at}::timestamptz, last_message_at), last_message_at)),
        ${side.delivered} = GREATEST(COALESCE(${side.delivered}, '-infinity'::timestamptz), LEAST(COALESCE(${at}::timestamptz, last_message_at), last_message_at))
      WHERE id = ${conversationId}::uuid
      RETURNING ${side.read} AS read`;
    const readAt = row?.read ?? null;
    void this.realtime.publish(this.counterpart(conversation, user.id), {
      type: 'read',
      conversationId,
      payload: { at: readAt },
    });
    return { readAt };
  }

  async messages(user: AuthUser, conversationId: string, before?: string) {
    const conversation = await this.participant(user, conversationId);
    if (!before) {
      const sellerId = conversation.buyerUserId === user.id ? undefined : conversation.sellerId;
      await this.markDelivered(user.id, sellerId, conversationId);
    }
    // ponytail: millisecond cursor; two messages in the same ms across a page edge could be skipped. Switch to an id cursor if threads get that busy.
    const cleared =
      conversation.buyerUserId === user.id ? conversation.buyerClearedAt : conversation.sellerClearedAt;
    const rows = await this.db.message.findMany({
      where: {
        conversationId,
        ...(before || cleared
          ? {
              createdAt: { ...(before ? { lt: new Date(before) } : {}), ...(cleared ? { gt: cleared } : {}) },
            }
          : {}),
      },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: PAGE + 1,
      select: MESSAGE_SELECT,
    });
    const page = rows.slice(0, PAGE).reverse();
    return {
      items: page,
      nextBefore: rows.length > PAGE ? page[0]!.createdAt.toISOString() : null,
      ...this.counterpartReceipts(conversation, user.id),
    };
  }

  async send(
    user: AuthUser,
    conversationId: string,
    rawBody: string,
    clientId?: string,
    attachments: string[] = [],
  ) {
    const conversation = await this.participant(user, conversationId);
    // Photos must be this sender's own uploads to their chat folder.
    this.images.assertOwned(attachments, user.id, 'chat');
    // Idempotent retry: the phone resends with the same client id after a timeout.
    const existing = clientId ? await this.byClientId(conversationId, user.id, clientId) : null;
    if (existing) return existing;
    const other = this.counterpart(conversation, user.id);
    if (await this.blocks.between(user.id, other)) {
      throw new ForbiddenException({ message: 'You cannot message this user', code: 'BLOCKED' });
    }
    await this.enforceRate(user);
    const { text, masked } = maskContactDetails(rawBody.trim());
    let message;
    try {
      message = await this.db.$transaction((tx) =>
        this.append(tx, conversation, user, 'text', text, masked, null, clientId ?? null, attachments),
      );
    } catch (error) {
      if (clientId && error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return (await this.byClientId(conversationId, user.id, clientId))!;
      }
      throw error;
    }
    return {
      ...message,
      ...(masked ? { notice: 'Contact details are hidden. Pay in Pikzu to stay protected.' } : {}),
    };
  }

  /** Archive / mute for the caller's side only. */
  async settings(user: AuthUser, conversationId: string, dto: { archived?: boolean; muted?: boolean }) {
    const c = await this.participant(user, conversationId);
    const buyer = c.buyerUserId === user.id;
    await this.db.conversation.update({
      where: { id: c.id },
      data: {
        ...(dto.archived !== undefined ? { [buyer ? 'buyerArchived' : 'sellerArchived']: dto.archived } : {}),
        ...(dto.muted !== undefined ? { [buyer ? 'buyerMuted' : 'sellerMuted']: dto.muted } : {}),
      },
    });
  }

  /** Delete for me: hides everything so far from the caller; the other side keeps the chat. */
  async clear(user: AuthUser, conversationId: string) {
    const c = await this.participant(user, conversationId);
    const buyer = c.buyerUserId === user.id;
    await this.db.conversation.update({
      where: { id: c.id },
      data: buyer
        ? { buyerClearedAt: new Date(), buyerArchived: false }
        : { sellerClearedAt: new Date(), sellerArchived: false },
    });
  }

  private byClientId(conversationId: string, senderUserId: string, clientId: string) {
    return this.db.message.findUnique({
      where: { conversationId_senderUserId_clientId: { conversationId, senderUserId, clientId } },
      select: MESSAGE_SELECT,
    });
  }

  /** Writes a message, bumps the conversation and emits events (used by offers too). */
  async append(
    tx: TxClient,
    conversation: ConversationWithParties,
    sender: AuthUser,
    kind: MessageKind,
    body: string,
    wasMasked: boolean,
    offerId: string | null,
    clientId: string | null = null,
    attachments: string[] = [],
  ) {
    const message = await tx.message.create({
      data: {
        conversationId: conversation.id,
        senderUserId: sender.id,
        kind,
        body,
        wasMasked,
        offerId,
        clientId,
        attachments,
      },
      select: MESSAGE_SELECT,
    });
    // Replying means the sender has seen everything before it.
    const own =
      conversation.buyerUserId === sender.id
        ? { buyerLastReadAt: message.createdAt, buyerLastDeliveredAt: message.createdAt }
        : { sellerLastReadAt: message.createdAt, sellerLastDeliveredAt: message.createdAt };
    // A new message brings the chat back into both inboxes.
    await tx.conversation.update({
      where: { id: conversation.id },
      data: { lastMessageAt: message.createdAt, ...own, buyerArchived: false, sellerArchived: false },
    });
    const recipientUserId = this.counterpart(conversation, sender.id);
    const recipientMuted =
      recipientUserId === conversation.buyerUserId ? conversation.buyerMuted : conversation.sellerMuted;
    await this.outbox.publish(tx, 'message.created', message.id, {
      conversationId: conversation.id,
      messageId: message.id,
      recipientUserId,
      muted: recipientMuted,
      senderName: sender.name.split(' ')[0] ?? 'Pikzu user',
      preview: body
        ? body.slice(0, 80)
        : attachments.length > 1
          ? `Sent ${attachments.length} photos`
          : 'Sent a photo',
    });
    // Live delivery is best effort; the outbox notification is the durable path.
    void this.realtime.publish(recipientUserId, {
      type: kind === 'offer' ? 'offer' : 'message',
      conversationId: conversation.id,
      payload: message,
    });
    return message;
  }

  async participant(user: AuthUser, conversationId: string): Promise<ConversationWithParties> {
    const conversation = await this.db.conversation.findUnique({
      where: { id: conversationId },
      include: { seller: { select: { userId: true } } },
    });
    if (!conversation || (conversation.buyerUserId !== user.id && conversation.seller.userId !== user.id)) {
      throw new NotFoundException();
    }
    return conversation;
  }

  counterpart(conversation: ConversationWithParties, userId: string): string {
    return conversation.buyerUserId === userId ? conversation.seller.userId : conversation.buyerUserId;
  }

  private async enforceRate(user: AuthUser): Promise<void> {
    const account = await this.db.user.findUnique({ where: { id: user.id }, select: { createdAt: true } });
    if (!account || Date.now() - account.createdAt.getTime() > NEW_ACCOUNT_DAYS * 86_400_000) return;
    const key = `msgrate:${user.id}:${Math.floor(Date.now() / 3_600_000)}`;
    const count = await this.redis.multi().incr(key).expire(key, 3600).exec();
    const sent = Number(count?.[0]?.[1] ?? 0);
    if (sent > NEW_ACCOUNT_MESSAGES_PER_HOUR) {
      throw new HttpException(
        {
          message: 'New accounts can send 30 messages an hour. Please wait a little.',
          code: 'MESSAGE_RATE_LIMIT',
        },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }
  }
}
