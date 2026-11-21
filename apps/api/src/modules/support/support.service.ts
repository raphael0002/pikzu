import {
  ConflictException,
  ForbiddenException,
  HttpException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClient, type Prisma, type SupportTicket } from '@pikzu/db';
import { isStaff, parseRoles } from '@pikzu/contracts';
import { AuditService } from '../../platform/audit/audit.service.js';
import { paged, type PageInput } from '../../platform/http/paging.js';
import { AppConfig } from '../../platform/config/config.module.js';
import { Mailer } from '../../platform/mail/mailer.js';
import { ticketEmail } from '../../platform/mail/templates.js';
import { CloudinaryImages } from '../../platform/storage/cloudinary-images.js';
import type { AuthUser } from '../identity/decorators.js';
import { NotificationService } from '../notifications/notification.service.js';

export const TICKET_CATEGORIES = [
  'order',
  'payment',
  'delivery',
  'account',
  'listing',
  'safety',
  'complaint',
  'other',
] as const;
export type TicketCategory = (typeof TICKET_CATEGORIES)[number];

/** First-reply targets: complaints get the legal 15 days; money and safety are urgent. */
export function firstReplyDue(category: TicketCategory, from: Date = new Date()): Date {
  const hours =
    category === 'complaint' ? 15 * 24 : category === 'payment' || category === 'safety' ? 24 : 48;
  return new Date(from.getTime() + hours * 3_600_000);
}

export function defaultPriority(category: TicketCategory): 'normal' | 'high' {
  return category === 'payment' || category === 'safety' ? 'high' : 'normal';
}

/**
 * Anti-spam limits per account (support desks commonly cap these): a few open tickets at a
 * time, a daily total, a short cooldown, and no stream of messages while nobody has replied.
 */
export const TICKET_LIMITS = {
  maxOpen: 3,
  perDay: 5,
  cooldownMs: 2 * 60_000,
  /** Customer messages in a row (no staff reply in between) before they must wait. */
  unansweredInARow: 5,
  maxMessagesPerTicket: 200,
} as const;

/** Lower-case words only, so "Refund NOT received!!" and "refund not received" match. */
const normalizeSubject = (s: string) =>
  s
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim();

export interface NewTicket {
  subject: string;
  category: TicketCategory;
  body: string;
  orderId?: string | undefined;
  attachments?: string[] | undefined;
}

/**
 * Help desk: customers open tickets and reply in a thread; staff pick them up, reply, add
 * internal notes, set status and priority. Everyone involved is told: staff on new tickets and
 * customer replies (in-app, push and the support inbox), customers on staff replies.
 */
@Injectable()
export class SupportService {
  private readonly logger = new Logger(SupportService.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly notifications: NotificationService,
    private readonly mailer: Mailer,
    private readonly config: AppConfig,
    private readonly audit: AuditService,
    private readonly images: CloudinaryImages,
  ) {}

  // ---- customers -------------------------------------------------------------------------

  async open(user: AuthUser, input: NewTicket) {
    if (!user.emailVerified) {
      throw new ForbiddenException({
        message: 'Verify your email before contacting support',
        code: 'EMAIL_NOT_VERIFIED',
      });
    }
    if (input.attachments?.length) this.images.assertOwned(input.attachments, user.id, 'support');
    await this.assertCanOpen(user.id, input.subject);
    if (input.orderId) {
      const order = await this.db.order.findUnique({
        where: { id: input.orderId },
        select: { buyerUserId: true, seller: { select: { userId: true } } },
      });
      if (!order || (order.buyerUserId !== user.id && order.seller.userId !== user.id)) {
        throw new ForbiddenException({ message: 'That order is not yours', code: 'NOT_YOUR_ORDER' });
      }
    }
    const ticket = await this.db.supportTicket.create({
      data: {
        userId: user.id,
        subject: input.subject,
        category: input.category,
        orderId: input.orderId ?? null,
        priority: defaultPriority(input.category),
        dueAt: firstReplyDue(input.category),
        messages: {
          create: { authorUserId: user.id, body: input.body, attachments: input.attachments ?? [] },
        },
      },
    });
    await this.tellStaff(ticket, `New ticket #${ticket.number}: ${ticket.subject}`, input.body, user.email);
    return this.mine(user, ticket.id);
  }

  async list(user: AuthUser) {
    return this.db.supportTicket.findMany({
      where: { userId: user.id },
      orderBy: { lastMessageAt: 'desc' },
      take: 100,
      select: {
        id: true,
        number: true,
        subject: true,
        category: true,
        status: true,
        lastMessageAt: true,
        lastFrom: true,
        createdAt: true,
      },
    });
  }

  /** A customer's own ticket, without staff notes. */
  async mine(user: AuthUser, id: string) {
    const ticket = await this.db.supportTicket.findUnique({
      where: { id },
      include: { messages: { where: { internal: false }, orderBy: { createdAt: 'asc' } } },
    });
    if (!ticket || ticket.userId !== user.id)
      throw new NotFoundException({ message: 'Ticket not found', code: 'NOT_FOUND' });
    return {
      ...this.summary(ticket),
      messages: ticket.messages.map((m) => ({
        id: m.id,
        fromStaff: m.fromStaff,
        body: m.body,
        attachments: m.attachments,
        createdAt: m.createdAt,
      })),
    };
  }

  /** The customer replies: a resolved ticket opens again. */
  async reply(user: AuthUser, id: string, body: string, attachments: string[] = []) {
    const ticket = await this.db.supportTicket.findUnique({ where: { id } });
    if (!ticket || ticket.userId !== user.id)
      throw new NotFoundException({ message: 'Ticket not found', code: 'NOT_FOUND' });
    if (ticket.status === 'closed') {
      throw new ForbiddenException({
        message: 'This ticket is closed. Open a new one.',
        code: 'TICKET_CLOSED',
      });
    }
    if (attachments.length) this.images.assertOwned(attachments, user.id, 'support');
    await this.assertCanReply(id);
    await this.db.$transaction([
      this.db.ticketMessage.create({ data: { ticketId: id, authorUserId: user.id, body, attachments } }),
      this.db.supportTicket.update({
        where: { id },
        data: { status: 'open', lastMessageAt: new Date(), lastFrom: 'user' },
      }),
    ]);
    await this.tellStaff(ticket, `#${ticket.number} has a new reply`, body, user.email);
    return this.mine(user, id);
  }

  /** Refuses a new ticket that would be spam: too many open, too many today, too soon, or a repeat. */
  private async assertCanOpen(userId: string, subject: string) {
    const day = new Date(Date.now() - 86_400_000);
    const [open, today, last, recent] = await Promise.all([
      this.db.supportTicket.count({ where: { userId, status: { in: ['open', 'waiting_on_user'] } } }),
      this.db.supportTicket.count({ where: { userId, createdAt: { gte: day } } }),
      this.db.supportTicket.findFirst({
        where: { userId },
        orderBy: { createdAt: 'desc' },
        select: { createdAt: true },
      }),
      this.db.supportTicket.findMany({
        where: { userId, createdAt: { gte: day }, status: { in: ['open', 'waiting_on_user'] } },
        select: { id: true, number: true, subject: true },
      }),
    ]);
    const same = recent.find((t) => normalizeSubject(t.subject) === normalizeSubject(subject));
    if (same) {
      throw new ConflictException({
        message: `You already have ticket #${same.number} about this. Add to it instead.`,
        code: 'DUPLICATE_TICKET',
        ticketId: same.id,
      });
    }
    if (open >= TICKET_LIMITS.maxOpen) {
      throw new ConflictException({
        message: `You have ${open} open tickets. Add to one of them, or wait for our reply.`,
        code: 'TOO_MANY_OPEN_TICKETS',
      });
    }
    if (today >= TICKET_LIMITS.perDay) {
      throw new HttpException(
        {
          message: 'You have opened the most tickets allowed today. Try again tomorrow.',
          code: 'TICKET_DAILY_LIMIT',
        },
        429,
      );
    }
    if (last && Date.now() - last.createdAt.getTime() < TICKET_LIMITS.cooldownMs) {
      throw new HttpException(
        {
          message: 'Please wait a couple of minutes before opening another ticket.',
          code: 'TICKET_COOLDOWN',
        },
        429,
      );
    }
  }

  /** A customer can't flood a ticket: after several messages with no reply, they wait for staff. */
  private async assertCanReply(ticketId: string) {
    const recent = await this.db.ticketMessage.findMany({
      where: { ticketId, internal: false },
      orderBy: { createdAt: 'desc' },
      take: TICKET_LIMITS.unansweredInARow,
      select: { fromStaff: true },
    });
    const total = await this.db.ticketMessage.count({ where: { ticketId } });
    if (total >= TICKET_LIMITS.maxMessagesPerTicket) {
      throw new ConflictException({ message: 'This ticket is full. Open a new one.', code: 'TICKET_FULL' });
    }
    if (recent.length >= TICKET_LIMITS.unansweredInARow && recent.every((m) => !m.fromStaff)) {
      throw new HttpException(
        {
          message: 'We have your messages. Please wait for our reply before sending more.',
          code: 'AWAITING_REPLY',
        },
        429,
      );
    }
  }

  async close(user: AuthUser, id: string) {
    const { count } = await this.db.supportTicket.updateMany({
      where: { id, userId: user.id },
      data: { status: 'closed' },
    });
    if (!count) throw new NotFoundException({ message: 'Ticket not found', code: 'NOT_FOUND' });
    return this.mine(user, id);
  }

  // ---- staff -----------------------------------------------------------------------------

  /**
   * The queue: [view] "mine" (assigned to me), "unassigned", "waiting" (customer replied last),
   * "all" open ones, or "done"; urgent and most overdue first. [q] matches the number or subject.
   */
  async queue(
    staff: AuthUser,
    { view, q, limit, offset }: PageInput & { view: 'mine' | 'unassigned' | 'waiting' | 'all' | 'done' },
  ) {
    const term = q?.trim();
    const where: Prisma.SupportTicketWhereInput = {
      ...(view === 'done'
        ? { status: { in: ['resolved', 'closed'] } }
        : { status: { in: ['open', 'waiting_on_user'] } }),
      ...(view === 'mine' ? { assigneeUserId: staff.id } : {}),
      ...(view === 'unassigned' ? { assigneeUserId: null } : {}),
      ...(view === 'waiting' ? { lastFrom: 'user', status: 'open' } : {}),
      ...(term
        ? {
            OR: [
              ...(/^#?\d+$/.test(term) ? [{ number: Number(term.replace('#', '')) }] : []),
              { subject: { contains: term, mode: 'insensitive' as const } },
            ],
          }
        : {}),
    };
    const { total, items: rows } = await paged(
      this.db.supportTicket.findMany({
        where,
        orderBy:
          view === 'done'
            ? [{ updatedAt: 'desc' }, { id: 'desc' }]
            : [{ priority: 'desc' }, { dueAt: 'asc' }, { id: 'asc' }],
        take: limit,
        skip: offset,
      }),
      this.db.supportTicket.count({ where }),
    );
    const users = await this.people(rows.flatMap((r) => [r.userId, r.assigneeUserId]));
    const now = Date.now();
    const items = rows.map((r) => ({
      ...this.summary(r),
      customer: users.get(r.userId) ?? null,
      assignee: r.assigneeUserId ? (users.get(r.assigneeUserId) ?? null) : null,
      overdue:
        !r.firstResponseAt &&
        r.dueAt.getTime() < now &&
        (r.status === 'open' || r.status === 'waiting_on_user'),
    }));
    return { total, items };
  }

  /** Counts for the queue tabs and the dashboard. */
  async stats(staff: AuthUser) {
    const active: Prisma.SupportTicketWhereInput = { status: { in: ['open', 'waiting_on_user'] } };
    const [open, mine, unassigned, overdue, waiting] = await Promise.all([
      this.db.supportTicket.count({ where: active }),
      this.db.supportTicket.count({ where: { ...active, assigneeUserId: staff.id } }),
      this.db.supportTicket.count({ where: { ...active, assigneeUserId: null } }),
      this.db.supportTicket.count({ where: { ...active, firstResponseAt: null, dueAt: { lt: new Date() } } }),
      this.db.supportTicket.count({ where: { status: 'open', lastFrom: 'user' } }),
    ]);
    return { open, mine, unassigned, overdue, waiting };
  }

  /** A ticket with everything, staff notes included, and the customer's recent orders. */
  async detail(id: string, viewer?: AuthUser) {
    if (viewer) {
      await this.audit.record({
        actorUserId: viewer.id,
        action: 'support.view',
        targetType: 'support_ticket',
        targetId: id,
      });
    }
    const ticket = await this.db.supportTicket.findUnique({
      where: { id },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (!ticket) throw new NotFoundException({ message: 'Ticket not found', code: 'NOT_FOUND' });
    const users = await this.people([
      ticket.userId,
      ticket.assigneeUserId,
      ...ticket.messages.map((m) => m.authorUserId),
    ]);
    const orders = await this.db.order.findMany({
      where: { OR: [{ buyerUserId: ticket.userId }, { seller: { userId: ticket.userId } }] },
      orderBy: { createdAt: 'desc' },
      take: 5,
      select: { id: true, number: true, state: true, totalPaisa: true, createdAt: true },
    });
    return {
      ...this.summary(ticket),
      customer: users.get(ticket.userId) ?? null,
      assignee: ticket.assigneeUserId ? (users.get(ticket.assigneeUserId) ?? null) : null,
      recentOrders: orders,
      messages: ticket.messages.map((m) => ({
        id: m.id,
        fromStaff: m.fromStaff,
        internal: m.internal,
        body: m.body,
        attachments: m.attachments,
        author: users.get(m.authorUserId) ?? null,
        createdAt: m.createdAt,
      })),
    };
  }

  /**
   * Staff reply (the customer is told) or internal note (staff only). A reply also assigns the
   * ticket to the replier if nobody has it, and marks it waiting on the customer unless a
   * status is given.
   */
  async staffReply(
    staff: AuthUser,
    id: string,
    body: string,
    internal: boolean,
    status?: 'open' | 'waiting_on_user' | 'resolved',
    ip?: string,
  ) {
    const ticket = await this.db.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException({ message: 'Ticket not found', code: 'NOT_FOUND' });
    const now = new Date();
    await this.db.$transaction([
      this.db.ticketMessage.create({
        data: { ticketId: id, authorUserId: staff.id, fromStaff: true, internal, body },
      }),
      this.db.supportTicket.update({
        where: { id },
        data: internal
          ? { assigneeUserId: ticket.assigneeUserId ?? staff.id }
          : {
              status: status ?? 'waiting_on_user',
              lastMessageAt: now,
              lastFrom: 'staff',
              firstResponseAt: ticket.firstResponseAt ?? now,
              assigneeUserId: ticket.assigneeUserId ?? staff.id,
            },
      }),
    ]);
    await this.audit.record({
      actorUserId: staff.id,
      action: internal ? 'support.note' : 'support.reply',
      targetType: 'support_ticket',
      targetId: id,
      ...(ip ? { ip } : {}),
    });
    if (!internal) await this.tellCustomer(ticket, body, status === 'resolved');
    return this.detail(id);
  }

  async update(
    staff: AuthUser,
    id: string,
    patch: {
      status?: SupportTicket['status'];
      priority?: SupportTicket['priority'];
      assigneeUserId?: string | null;
    },
    ip?: string,
  ) {
    const ticket = await this.db.supportTicket.findUnique({ where: { id } });
    if (!ticket) throw new NotFoundException({ message: 'Ticket not found', code: 'NOT_FOUND' });
    if (patch.assigneeUserId) {
      const assignee = await this.db.user.findUnique({
        where: { id: patch.assigneeUserId },
        select: { role: true },
      });
      if (!assignee || !isStaff(parseRoles(assignee.role))) {
        throw new ForbiddenException({ message: 'Tickets can only go to staff', code: 'NOT_STAFF' });
      }
    }
    await this.db.supportTicket.update({ where: { id }, data: patch });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'support.update',
      targetType: 'support_ticket',
      targetId: id,
      metadata: patch as Prisma.InputJsonObject,
      ...(ip ? { ip } : {}),
    });
    if (patch.assigneeUserId && patch.assigneeUserId !== staff.id) {
      await this.notifications.notify(patch.assigneeUserId, {
        type: 'support.assigned',
        title: `Ticket #${ticket.number} is yours`,
        body: ticket.subject,
        data: { ticketId: id },
      });
    }
    if (patch.status === 'resolved' && ticket.status !== 'resolved')
      await this.tellCustomer(ticket, null, true);
    return this.detail(id);
  }

  /** People who can be assigned tickets (support and admin staff). */
  async agents() {
    const rows = await this.db.user.findMany({
      where: { OR: [{ role: { contains: 'support' } }, { role: { contains: 'admin' } }] },
      select: { id: true, name: true, email: true, role: true },
      take: 100,
    });
    return rows
      .filter((u) => isStaff(parseRoles(u.role)))
      .map(({ id, name, email }) => ({ id, name, email }));
  }

  // ---- helpers ---------------------------------------------------------------------------

  private summary(t: SupportTicket) {
    return {
      id: t.id,
      number: t.number,
      subject: t.subject,
      category: t.category,
      orderId: t.orderId,
      status: t.status,
      priority: t.priority,
      dueAt: t.dueAt,
      firstResponseAt: t.firstResponseAt,
      lastMessageAt: t.lastMessageAt,
      lastFrom: t.lastFrom,
      createdAt: t.createdAt,
    };
  }

  private async people(ids: (string | null)[]) {
    const unique = [...new Set(ids.filter((i): i is string => !!i))];
    const rows = await this.db.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, name: true, email: true },
    });
    return new Map(rows.map((u) => [u.id, u]));
  }

  /**
   * New ticket or customer reply: the assignee (or every support agent when unassigned) gets
   * an in-app notification and a push; the support inbox gets an email. Failures never break
   * the customer's request.
   */
  private async tellStaff(ticket: SupportTicket, title: string, body: string, customerEmail: string) {
    try {
      const to = ticket.assigneeUserId ? [ticket.assigneeUserId] : (await this.agents()).map((a) => a.id);
      await Promise.all(
        to.map((userId) =>
          this.notifications.notify(userId, {
            type: 'support.ticket',
            title,
            body: body.slice(0, 140),
            data: { ticketId: ticket.id },
          }),
        ),
      );
      await this.mailer.send(
        ticketEmail({
          to: this.config.env.SUPPORT_EMAIL,
          subject: title,
          heading: title,
          body: `${body}\n\nFrom: ${customerEmail} · Category: ${ticket.category}`,
          url: `${this.config.env.ADMIN_URL}/tickets?id=${ticket.id}`,
          action: 'Open in the admin console',
        }),
      );
    } catch (error) {
      this.logger.warn(`support staff notification failed: ${String(error)}`);
    }
  }

  private async tellCustomer(ticket: SupportTicket, reply: string | null, resolved: boolean) {
    const title = resolved
      ? `Ticket #${ticket.number} resolved`
      : `Pikzu Support replied on #${ticket.number}`;
    const body = reply?.slice(0, 140) ?? 'Reply in the app if anything is still wrong.';
    try {
      await this.notifications.notify(ticket.userId, {
        type: 'support.reply',
        title,
        body,
        data: { ticketId: ticket.id },
      });
      const user = await this.db.user.findUnique({ where: { id: ticket.userId }, select: { email: true } });
      if (user?.email) {
        await this.mailer.send(
          ticketEmail({
            to: user.email,
            subject: title,
            heading: title,
            body:
              reply ??
              'We marked your ticket as resolved. If anything is still wrong, reply and it opens again.',
            url: `${this.config.env.WEB_URL}/help?ticket=${ticket.id}`,
            action: 'View your ticket',
          }),
        );
      }
    } catch (error) {
      this.logger.warn(`support customer notification failed: ${String(error)}`);
    }
  }
}
