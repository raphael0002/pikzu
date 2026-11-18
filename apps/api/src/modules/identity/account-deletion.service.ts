import { ConflictException, ForbiddenException, Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import { AuthService } from './auth.service.js';
import type { AuthUser } from './decorators.js';

export const DELETION_GRACE_DAYS = 30;
const DAY_MS = 86_400_000;
/** Orders still moving: an account can't be deleted until they finish. */
const OPEN_ORDER_STATES = [
  'CREATED',
  'PAYMENT_PENDING',
  'PAID_HELD',
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
  'DISPUTED',
] as const;

/**
 * Delete account with a 30-day grace period. Asking signs out every device and hides the
 * shop's items; signing in within 30 days offers Reactivate (which restores them); after 30
 * days the account is anonymised. Orders, payments and invoices stay (tax and consumer law),
 * linked to "Deleted user".
 */
@Injectable()
export class AccountDeletion {
  private readonly logger = new Logger(AccountDeletion.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly auth: AuthService,
    private readonly audit: AuditService,
  ) {}

  /** True when the account can sign in with a password (so deleting asks for it). */
  async hasPassword(userId: string): Promise<boolean> {
    return (
      (await this.db.account.count({
        where: { userId, providerId: 'credential', password: { not: null } },
      })) > 0
    );
  }

  async request(user: AuthUser, input: { password?: string | undefined; confirm: string }, ip?: string) {
    if (input.confirm.trim().toUpperCase() !== 'DELETE') {
      throw new ForbiddenException({ message: 'Type DELETE to confirm', code: 'CONFIRMATION_REQUIRED' });
    }
    const credential = await this.db.account.findFirst({
      where: { userId: user.id, providerId: 'credential', password: { not: null } },
      select: { password: true },
    });
    if (credential?.password) {
      const ctx = await this.auth.auth.$context;
      const ok = input.password
        ? await ctx.password.verify({ hash: credential.password, password: input.password })
        : false;
      if (!ok)
        throw new ForbiddenException({ message: 'Your password is not right', code: 'INVALID_PASSWORD' });
    }
    const open = await this.db.order.count({
      where: {
        state: { in: [...OPEN_ORDER_STATES] },
        OR: [{ buyerUserId: user.id }, { seller: { userId: user.id } }],
      },
    });
    if (open > 0) {
      throw new ConflictException({
        message: `You have ${open} order${open === 1 ? '' : 's'} in progress. Finish or cancel them first.`,
        code: 'ACCOUNT_HAS_OPEN_ORDERS',
      });
    }
    const now = new Date();
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { deletionRequestedAt: now } });
      // Hide the shop's items the way "delete listing" does (restorable), marked by the date.
      const items = await tx.listing.findMany({
        where: { seller: { userId: user.id }, status: { in: ['active', 'pending_review'] } },
        select: { id: true, status: true },
      });
      for (const item of items) {
        await tx.listing.update({
          where: { id: item.id },
          data: { status: 'removed', archivedAt: now, statusBeforeArchive: item.status },
        });
      }
    });
    await (await this.auth.auth.$context).internalAdapter.deleteUserSessions(user.id);
    await this.audit.record({
      actorUserId: user.id,
      action: 'account.deletion_requested',
      targetType: 'user',
      targetId: user.id,
      ...(ip ? { ip } : {}),
    });
    return { deletionScheduledFor: new Date(now.getTime() + DELETION_GRACE_DAYS * DAY_MS) };
  }

  /** Cancels the deletion and brings back the items hidden by it. */
  async reactivate(user: AuthUser, ip?: string) {
    const current = await this.db.user.findUnique({
      where: { id: user.id },
      select: { deletionRequestedAt: true },
    });
    const since = current?.deletionRequestedAt;
    if (!since) return { reactivated: false };
    await this.db.$transaction(async (tx) => {
      await tx.user.update({ where: { id: user.id }, data: { deletionRequestedAt: null } });
      const hidden = await tx.listing.findMany({
        where: { seller: { userId: user.id }, status: 'removed', archivedAt: { gte: since } },
        select: { id: true, statusBeforeArchive: true },
      });
      for (const item of hidden) {
        await tx.listing.update({
          where: { id: item.id },
          data: {
            status: item.statusBeforeArchive ?? 'pending_review',
            archivedAt: null,
            statusBeforeArchive: null,
          },
        });
      }
    });
    await this.audit.record({
      actorUserId: user.id,
      action: 'account.reactivated',
      targetType: 'user',
      targetId: user.id,
      ...(ip ? { ip } : {}),
    });
    return { reactivated: true };
  }

  /**
   * Daily: accounts past the grace period are anonymised. Personal data goes; orders,
   * payments and invoices stay attached to "Deleted user".
   */
  async purgeDue(now = new Date()): Promise<number> {
    const due = await this.db.user.findMany({
      where: {
        deletionRequestedAt: { lt: new Date(now.getTime() - DELETION_GRACE_DAYS * DAY_MS) },
        deletedAt: null,
      },
      select: { id: true },
      take: 100,
    });
    const ctx = await this.auth.auth.$context;
    for (const { id } of due) {
      try {
        await ctx.internalAdapter.deleteUserSessions(id);
        await this.db.$transaction(async (tx) => {
          await tx.account.deleteMany({ where: { userId: id } });
          await tx.pushToken.deleteMany({ where: { userId: id } });
          await tx.notification.deleteMany({ where: { userId: id } });
          await tx.listingSave.deleteMany({ where: { userId: id } });
          await tx.follow.deleteMany({ where: { followerUserId: id } });
          const seller = await tx.seller.findUnique({ where: { userId: id }, select: { id: true } });
          if (seller) {
            await tx.seller.update({
              where: { id: seller.id },
              data: {
                handle: `deleted_${seller.id.replace(/-/g, '').slice(0, 12)}`,
                displayName: 'Deleted shop',
                avatarUrl: null,
                bio: null,
                payoutDetailsEnc: null,
                payoutMethod: null,
                suspendedAt: now,
              },
            });
            await tx.listing.updateMany({
              where: { sellerId: seller.id, status: { not: 'sold' } },
              data: { status: 'removed' },
            });
          }
          await tx.user.update({
            where: { id },
            data: {
              name: 'Deleted user',
              email: `deleted+${id}@users.pikzu.invalid`,
              image: null,
              emailVerified: false,
              banned: true,
              banReason: 'account deleted',
              deletedAt: now,
            },
          });
        });
      } catch (error) {
        this.logger.error(`account purge failed for ${id}: ${String(error)}`);
      }
    }
    return due.length;
  }
}
