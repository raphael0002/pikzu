import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient, ReportStatus, type Prisma, type ReportTarget, type TxClient } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import { ilike, tally, type PageInput } from '../../platform/http/paging.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import type { AuthUser } from '../identity/decorators.js';

export const REPORT_STATUSES = Object.values(ReportStatus);

export type ReportAction = 'dismiss' | 'remove_listing' | 'suspend_seller' | 'ban_user';

/** User reports and the moderator actions that resolve them. */
@Injectable()
export class ReportService {
  constructor(
    private readonly db: PrismaClient,
    private readonly outbox: Outbox,
    private readonly audit: AuditService,
  ) {}

  async create(
    user: AuthUser,
    input: { targetType: ReportTarget; targetId: string; reason: string; details?: string | undefined },
  ) {
    if (input.targetType === 'user' && input.targetId === user.id) {
      throw new BadRequestException({ message: 'You cannot report yourself', code: 'SELF_REPORT' });
    }
    const report = await this.db.report.create({
      data: {
        reporterUserId: user.id,
        targetType: input.targetType,
        targetId: input.targetId,
        reason: input.reason,
        details: input.details ?? null,
      },
    });
    return { id: report.id, status: report.status };
  }

  /** Default: open reports, oldest first. `q` matches the reason, details or the target id. */
  async list(
    q: PageInput<'createdAt'> & {
      status?: ReportStatus | 'all' | undefined;
      targetType?: ReportTarget | undefined;
    },
  ) {
    const term = q.q?.trim();
    const base: Prisma.ReportWhereInput = {
      ...(q.targetType ? { targetType: q.targetType } : {}),
      ...(term ? { OR: [{ reason: ilike(term) }, { details: ilike(term) }, { targetId: term }] } : {}),
    };
    const where: Prisma.ReportWhereInput = {
      ...base,
      ...(q.status === 'all' ? {} : { status: q.status ?? 'open' }),
    };
    const dir = q.sort ? q.dir : 'asc';
    const [items, total, groups] = await Promise.all([
      this.db.report.findMany({
        where,
        orderBy: [{ createdAt: dir }, { id: dir }],
        take: q.limit,
        skip: q.offset,
      }),
      this.db.report.count({ where }),
      this.db.report.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    return { total, items, counts: tally(groups, 'status', REPORT_STATUSES) };
  }

  async resolve(staff: AuthUser, reportId: string, action: ReportAction, note: string, ip?: string) {
    await this.db.$transaction(async (tx) => {
      const report = await tx.report.findUnique({ where: { id: reportId } });
      if (!report) throw new NotFoundException();
      if (report.status !== 'open')
        throw new ConflictException({ message: 'Report already handled', code: 'REPORT_HANDLED' });

      if (action === 'remove_listing') {
        if (report.targetType !== 'listing')
          throw new BadRequestException({ message: 'Not a listing report', code: 'WRONG_TARGET' });
        await this.removeListings(tx, { id: report.targetId });
      }
      if (action === 'suspend_seller' || action === 'ban_user') {
        const userId = await this.targetUser(tx, report.targetType, report.targetId);
        const seller = await tx.seller.findUnique({ where: { userId }, select: { id: true } });
        if (seller) {
          await tx.seller.update({ where: { id: seller.id }, data: { suspendedAt: new Date() } });
          await this.removeListings(tx, {
            sellerId: seller.id,
            status: { in: ['active', 'pending_review'] },
          });
        }
        if (action === 'ban_user') {
          await tx.user.update({ where: { id: userId }, data: { banned: true, banReason: note } });
          await tx.session.deleteMany({ where: { userId } });
        }
      }

      await tx.report.update({
        where: { id: reportId },
        data: {
          status: action === 'dismiss' ? 'dismissed' : 'actioned',
          handledByUserId: staff.id,
          handledAt: new Date(),
        },
      });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: `report.${action}`,
          targetType: report.targetType,
          targetId: report.targetId,
          metadata: { reportId, note },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
    });
    return { id: reportId, action };
  }

  private async targetUser(tx: TxClient, type: ReportTarget, id: string): Promise<string> {
    if (type === 'user') return id;
    if (type === 'seller')
      return (await tx.seller.findUniqueOrThrow({ where: { id }, select: { userId: true } })).userId;
    if (type === 'listing') {
      return (
        await tx.listing.findUniqueOrThrow({
          where: { id },
          select: { seller: { select: { userId: true } } },
        })
      ).seller.userId;
    }
    return (await tx.message.findUniqueOrThrow({ where: { id }, select: { senderUserId: true } }))
      .senderUserId;
  }

  private async removeListings(
    tx: TxClient,
    where: { id?: string; sellerId?: string; status?: { in: ('active' | 'pending_review')[] } },
  ) {
    const listings = await tx.listing.findMany({
      where: { ...where, status: where.status ?? { not: 'removed' } },
      select: { id: true },
    });
    for (const { id } of listings) {
      await tx.listing.update({
        where: { id },
        data: { status: 'removed', moderationStatus: 'rejected', moderationReason: 'Removed after a report' },
      });
      await this.outbox.publish(tx, 'listing.removed', id, { listingId: id });
    }
  }
}
