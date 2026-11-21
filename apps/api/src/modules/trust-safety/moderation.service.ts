import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { ModerationStatus, PrismaClient, type Prisma, type TxClient } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import { ilike, tally, type PageInput } from '../../platform/http/paging.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import { StorageService } from '../../platform/storage/storage.service.js';
import type { AuthUser } from '../identity/decorators.js';
import { findProhibitedTerms } from './prohibited-terms.js';

export interface ModerationInput {
  title: string;
  description: string;
  specs: Record<string, unknown>;
  seller: { completedOrders: number; kycStatus: string };
  imeiRequired: boolean;
}

export interface ModerationVerdict {
  status: 'approved' | 'pending' | 'flagged';
  labels: string[];
  source: 'auto' | 'imei';
}

/** Sellers with fewer completed orders (and no KYC) get human review before going live. */
const NEW_SELLER_ORDER_THRESHOLD = 3;

export const MODERATION_DECIDED = 'listing.moderation_decided';
export const MODERATION_STATUSES = Object.values(ModerationStatus);

@Injectable()
export class ModerationService {
  constructor(
    private readonly db: PrismaClient,
    private readonly outbox: Outbox,
    private readonly audit: AuditService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Automated first pass. Prohibited wording → flagged (human queue, priority);
   * new sellers and IMEI checks → pending human review; otherwise approved.
   * A content-safety model can be added here later; its hits become `flagged` labels.
   */
  assess(input: ModerationInput): ModerationVerdict {
    const specText = Object.values(input.specs)
      .filter((v): v is string => typeof v === 'string')
      .join(' ');
    const labels = findProhibitedTerms(input.title, input.description, specText);
    const prohibited = labels.length > 0;
    const isNewSeller =
      input.seller.completedOrders < NEW_SELLER_ORDER_THRESHOLD && input.seller.kycStatus !== 'verified';
    if (isNewSeller) labels.push('new_seller');
    if (input.imeiRequired) labels.push('imei_check');

    return {
      status: prohibited ? 'flagged' : labels.length ? 'pending' : 'approved',
      labels,
      source: input.imeiRequired ? 'imei' : 'auto',
    };
  }

  /** Opens (or refreshes) the review case for a listing inside the caller's transaction. */
  async openCase(tx: TxClient, listingId: string, verdict: ModerationVerdict): Promise<void> {
    if (verdict.status === 'approved') return;
    const open = await tx.moderationCase.findFirst({
      where: { listingId, status: { in: ['pending', 'flagged'] } },
      select: { id: true },
    });
    const data = {
      status: verdict.status,
      labels: verdict.labels as Prisma.InputJsonArray,
      source: verdict.source,
    } as const;
    if (open) await tx.moderationCase.update({ where: { id: open.id }, data });
    else await tx.moderationCase.create({ data: { listingId, ...data } });
  }

  /**
   * Admin list: default is the open queue (pending + flagged); `status` picks one status or `all`
   * (decided cases included). `q` matches the listing title or the shop handle.
   */
  async list(q: PageInput<'createdAt'> & { status?: ModerationStatus | 'all' | undefined }) {
    const term = q.q?.trim();
    const base: Prisma.ModerationCaseWhereInput = term
      ? {
          listing: {
            OR: [
              { title: ilike(term) },
              { seller: { handle: { contains: term.replace(/^@/, '').toLowerCase() } } },
            ],
          },
        }
      : {};
    const where: Prisma.ModerationCaseWhereInput = {
      ...base,
      ...(q.status === 'all'
        ? {}
        : { status: q.status ?? { in: [ModerationStatus.pending, ModerationStatus.flagged] } }),
    };
    const [items, total, groups] = await Promise.all([
      this.queue(where, q.sort ? [{ createdAt: q.dir }] : undefined, q.limit, q.offset),
      this.db.moderationCase.count({ where }),
      this.db.moderationCase.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    return { total, items, counts: tally(groups, 'status', MODERATION_STATUSES) };
  }

  async queue(
    where: Prisma.ModerationCaseWhereInput,
    // Flagged (prohibited wording) first, then oldest first: 2-hour review target.
    orderBy: Prisma.ModerationCaseOrderByWithRelationInput[] = [{ status: 'desc' }, { createdAt: 'asc' }],
    take = 50,
    skip = 0,
  ) {
    const cases = await this.db.moderationCase.findMany({
      where,
      orderBy,
      take,
      skip,
      include: {
        listing: {
          select: {
            id: true,
            title: true,
            description: true,
            pricePaisa: true,
            categorySlug: true,
            specs: true,
            proofCode: true,
            imeiCheckStatus: true,
            seller: {
              select: { id: true, handle: true, displayName: true, completedOrders: true, kycStatus: true },
            },
            mediaAsset: {
              select: { status: true, rendition720Key: true, posterKey: true, originalKey: true },
            },
          },
        },
      },
    });
    return Promise.all(
      cases.map(async (c) => ({
        id: c.id,
        status: c.status,
        source: c.source,
        labels: c.labels as string[],
        createdAt: c.createdAt,
        listing: {
          ...c.listing,
          mediaAsset: undefined,
          media: c.listing.mediaAsset && {
            status: c.listing.mediaAsset.status,
            clipUrl: c.listing.mediaAsset.rendition720Key
              ? this.storage.publicUrl(c.listing.mediaAsset.rendition720Key)
              : await this.storage.presignPrivateDownload(c.listing.mediaAsset.originalKey),
            posterUrl: c.listing.mediaAsset.posterKey
              ? this.storage.publicUrl(c.listing.mediaAsset.posterKey)
              : null,
          },
        },
      })),
    );
  }

  async decide(
    staff: AuthUser,
    caseId: string,
    input: {
      decision: 'approve' | 'reject';
      note?: string | undefined;
      imeiResult?: 'clear' | 'blocked' | undefined;
    },
    ip?: string,
  ) {
    return this.db.$transaction(async (tx) => {
      const found = await tx.moderationCase.findUnique({ where: { id: caseId } });
      if (!found) throw new NotFoundException();
      if (found.status !== 'pending' && found.status !== 'flagged') {
        throw new ConflictException({ message: 'Case already decided', code: 'CASE_DECIDED' });
      }
      // A device flagged in the MDMS registry is never approved.
      const approve = input.decision === 'approve' && input.imeiResult !== 'blocked';
      const status = approve ? 'approved' : 'rejected';

      const decided = await tx.moderationCase.update({
        where: { id: caseId },
        data: { status, reviewerUserId: staff.id, reviewedAt: new Date(), note: input.note ?? null },
      });
      await tx.listing.update({
        where: { id: found.listingId },
        data: {
          moderationStatus: status,
          moderationReason: approve ? null : (input.note ?? 'Rejected by moderation'),
          ...(input.imeiResult ? { imeiCheckStatus: input.imeiResult } : {}),
        },
      });
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: `moderation.${approve ? 'approve' : 'reject'}`,
          targetType: 'listing',
          targetId: found.listingId,
          metadata: { caseId, note: input.note, imeiResult: input.imeiResult },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
      await this.outbox.publish(tx, MODERATION_DECIDED, found.listingId, {
        listingId: found.listingId,
        status,
      });
      return { id: decided.id, status: decided.status };
    });
  }
}
