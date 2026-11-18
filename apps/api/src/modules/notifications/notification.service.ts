import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient, type Prisma } from '@pikzu/db';
import type { AuthUser } from '../identity/decorators.js';
import { PushSender, SmsSender } from './senders.js';

export interface NotificationInput {
  type: string;
  title: string;
  body: string;
  data?: Record<string, string>;
  /** Phone to text when the user has no push token (order-critical updates only). */
  smsFallbackPhone?: string;
}

/** In-app inbox + push, with SMS as the fallback for users without the app. */
@Injectable()
export class NotificationService {
  private readonly logger = new Logger(NotificationService.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly push: PushSender,
    private readonly sms: SmsSender,
  ) {}

  async notify(userId: string, input: NotificationInput): Promise<void> {
    await this.db.notification.create({
      data: {
        userId,
        type: input.type,
        title: input.title,
        body: input.body,
        data: (input.data ?? {}) as Prisma.InputJsonObject,
      },
    });
    // Delivery failures never fail the caller: the in-app record is the source of truth.
    try {
      const tokens = await this.db.pushToken.findMany({ where: { userId }, select: { token: true } });
      if (tokens.length) {
        const { invalidTokens } = await this.push.send(
          tokens.map((t) => t.token),
          { title: input.title, body: input.body, data: { type: input.type, ...(input.data ?? {}) } },
        );
        if (invalidTokens.length)
          await this.db.pushToken.deleteMany({ where: { token: { in: invalidTokens } } });
      } else if (input.smsFallbackPhone) {
        await this.sms.send(input.smsFallbackPhone, `${input.title}. ${input.body}`);
      }
    } catch (error) {
      this.logger.warn(`delivery to ${userId} failed: ${(error as Error).message}`);
    }
  }

  async list(user: AuthUser) {
    return this.db.notification.findMany({
      where: { userId: user.id },
      orderBy: { createdAt: 'desc' },
      take: 100,
      select: { id: true, type: true, title: true, body: true, data: true, readAt: true, createdAt: true },
    });
  }

  async markRead(user: AuthUser, ids: string[] | 'all'): Promise<void> {
    await this.db.notification.updateMany({
      where: { userId: user.id, readAt: null, ...(ids === 'all' ? {} : { id: { in: ids } }) },
      data: { readAt: new Date() },
    });
  }

  async registerToken(user: AuthUser, token: string, platform: string): Promise<void> {
    await this.db.pushToken.upsert({
      where: { token },
      create: { userId: user.id, token, platform },
      update: { userId: user.id, platform },
    });
  }

  async removeToken(user: AuthUser, token: string): Promise<void> {
    await this.db.pushToken.deleteMany({ where: { token, userId: user.id } });
  }
}
