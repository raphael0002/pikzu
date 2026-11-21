import {
  ConflictException,
  Injectable,
  NotFoundException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { isStaff } from '@pikzu/contracts';
import { DisputeStatus, PrismaClient, type Prisma } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import { sortBy, tally, type PageInput } from '../../platform/http/paging.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import { StorageService } from '../../platform/storage/storage.service.js';
import type { AuthUser } from '../identity/decorators.js';
import { OrderStateService } from '../orders/order-state.service.js';

/** Grievance period: every dispute gets a decision within 15 days. */
const DECISION_DAYS = 15;
/** Buyers with this many claims must go through the grievance desk instead. */
const MAX_OPEN_CLAIMS = 3;

export const DISPUTE_DECIDED = 'dispute.decided';
export const DISPUTE_STATUSES = Object.values(DisputeStatus);

type DisputeWithOrder = Prisma.DisputeGetPayload<{
  include: {
    order: {
      select: {
        id: true;
        number: true;
        buyerUserId: true;
        totalPaisa: true;
        seller: { select: { id: true; userId: true; handle: true } };
      };
    };
  };
}>;

@Injectable()
export class DisputeService {
  constructor(
    private readonly db: PrismaClient,
    private readonly states: OrderStateService,
    private readonly storage: StorageService,
    private readonly outbox: Outbox,
    private readonly audit: AuditService,
  ) {}

  /** Only "not as described", only inside the claim window, only with uncut unboxing video. */
  async open(buyer: AuthUser, orderId: string, input: { description: string; evidenceMediaIds: string[] }) {
    const order = await this.db.order.findFirst({ where: { id: orderId, buyerUserId: buyer.id } });
    if (!order) throw new NotFoundException();
    if (order.state !== 'DELIVERED') {
      throw new ConflictException({
        message: 'Only delivered orders can be disputed',
        code: 'NOT_DISPUTABLE',
      });
    }
    if (!order.releaseAt || order.releaseAt <= new Date()) {
      throw new ConflictException({
        message: 'The claim window for this order has closed',
        code: 'CLAIM_WINDOW_CLOSED',
      });
    }
    const profile = await this.db.buyerProfile.findUnique({ where: { userId: buyer.id } });
    if ((profile?.claimsCount ?? 0) >= MAX_OPEN_CLAIMS) {
      throw new UnprocessableEntityException({
        message: 'You have reached the claim limit. Please contact our grievance desk.',
        code: 'CLAIM_LIMIT',
      });
    }
    const evidence = await this.db.mediaAsset.count({
      where: {
        id: { in: input.evidenceMediaIds },
        ownerUserId: buyer.id,
        kind: 'dispute_clip',
        status: { in: ['uploaded', 'processing', 'ready'] },
      },
    });
    if (evidence !== input.evidenceMediaIds.length) {
      throw new NotFoundException({ message: 'Unboxing video not found', code: 'EVIDENCE_NOT_FOUND' });
    }

    const dispute = await this.db.$transaction(async (tx) => {
      await this.states.applyInTx(
        tx,
        orderId,
        'OPEN_DISPUTE',
        { type: 'buyer', id: buyer.id },
        { reason: input.description },
      );
      const created = await tx.dispute.create({
        data: {
          orderId,
          openedByUserId: buyer.id,
          reason: 'not_as_described',
          description: input.description,
          evidenceMediaIds: input.evidenceMediaIds,
          deadlineAt: new Date(Date.now() + DECISION_DAYS * 86_400_000),
        },
      });
      await tx.buyerProfile.upsert({
        where: { userId: buyer.id },
        create: { userId: buyer.id, claimsCount: 1 },
        update: { claimsCount: { increment: 1 } },
      });
      await this.outbox.publish(tx, 'dispute.opened', created.id, { disputeId: created.id, orderId });
      return created;
    });
    return this.view(dispute.id, buyer);
  }

  async respond(seller: AuthUser, disputeId: string, message: string) {
    const dispute = await this.load(disputeId);
    if (dispute.order.seller.userId !== seller.id) throw new NotFoundException();
    if (dispute.status !== 'open' && dispute.status !== 'under_review') {
      throw new ConflictException({ message: 'Dispute already decided', code: 'DISPUTE_DECIDED' });
    }
    await this.db.dispute.update({
      where: { id: disputeId },
      data: { sellerResponse: message, status: 'under_review' },
    });
    return this.view(disputeId, seller);
  }

  async view(disputeId: string, viewer: AuthUser) {
    const dispute = await this.load(disputeId);
    const party = dispute.order.buyerUserId === viewer.id || dispute.order.seller.userId === viewer.id;
    if (!party && !isStaff(viewer.roles)) throw new NotFoundException();
    return this.present(dispute);
  }

  /** Default: the open queue (open + under review), nearest deadline first. `status=all` adds decided ones. */
  async list(q: PageInput<'createdAt' | 'deadlineAt'> & { status?: DisputeStatus | 'all' | undefined }) {
    const term = q.q?.trim();
    const base: Prisma.DisputeWhereInput = term
      ? {
          order: {
            OR: [
              { number: term.toUpperCase().replace(/^#/, '') },
              { seller: { handle: { contains: term.replace(/^@/, '').toLowerCase() } } },
            ],
          },
        }
      : {};
    const where: Prisma.DisputeWhereInput = {
      ...base,
      ...(q.status === 'all'
        ? {}
        : { status: q.status ?? { in: [DisputeStatus.open, DisputeStatus.under_review] } }),
    };
    const [disputes, total, groups] = await Promise.all([
      this.db.dispute.findMany({
        where,
        orderBy: q.sort ? [sortBy(q.sort, q.dir), { id: q.dir }] : { deadlineAt: 'asc' },
        take: q.limit,
        skip: q.offset,
        include: {
          order: {
            select: {
              id: true,
              number: true,
              buyerUserId: true,
              totalPaisa: true,
              seller: { select: { id: true, userId: true, handle: true } },
            },
          },
        },
      }),
      this.db.dispute.count({ where }),
      this.db.dispute.groupBy({ by: ['status'], where: base, _count: true }),
    ]);
    return {
      total,
      items: await Promise.all(disputes.map((d) => this.present(d))),
      counts: tally(groups, 'status', DISPUTE_STATUSES),
    };
  }

  async decide(staff: AuthUser, disputeId: string, outcome: 'refund' | 'release', note: string, ip?: string) {
    const result = await this.db.$transaction(async (tx) => {
      const dispute = await tx.dispute.findUnique({
        where: { id: disputeId },
        include: { order: { select: { sellerId: true } } },
      });
      if (!dispute) throw new NotFoundException();
      if (dispute.status !== 'open' && dispute.status !== 'under_review') {
        throw new ConflictException({ message: 'Dispute already decided', code: 'DISPUTE_DECIDED' });
      }
      await this.states.applyInTx(
        tx,
        dispute.orderId,
        outcome === 'refund' ? 'RESOLVE_REFUND' : 'RESOLVE_RELEASE',
        { type: 'admin', id: staff.id },
        { reason: note },
      );
      const updated = await tx.dispute.update({
        where: { id: disputeId },
        data: {
          status: outcome === 'refund' ? 'resolved_refund' : 'resolved_release',
          decisionNote: note,
          decidedByUserId: staff.id,
          decidedAt: new Date(),
        },
      });
      if (outcome === 'refund') {
        await tx.seller.update({
          where: { id: dispute.order.sellerId },
          data: { disputedOrders: { increment: 1 } },
        });
      }
      await this.audit.record(
        {
          actorUserId: staff.id,
          action: `dispute.${outcome}`,
          targetType: 'dispute',
          targetId: disputeId,
          metadata: { orderId: dispute.orderId, note },
          ...(ip ? { ip } : {}),
        },
        tx,
      );
      await this.outbox.publish(tx, DISPUTE_DECIDED, disputeId, {
        sellerId: dispute.order.sellerId,
        outcome,
      });
      return updated;
    });
    return { id: result.id, status: result.status };
  }

  private async load(disputeId: string): Promise<DisputeWithOrder> {
    const dispute = await this.db.dispute.findUnique({
      where: { id: disputeId },
      include: {
        order: {
          select: {
            id: true,
            number: true,
            buyerUserId: true,
            totalPaisa: true,
            seller: { select: { id: true, userId: true, handle: true } },
          },
        },
      },
    });
    if (!dispute) throw new NotFoundException();
    return dispute;
  }

  private async present(dispute: DisputeWithOrder) {
    const media = await this.db.mediaAsset.findMany({
      where: { id: { in: dispute.evidenceMediaIds } },
      select: { id: true, originalKey: true, durationMs: true, status: true },
    });
    return {
      id: dispute.id,
      orderId: dispute.orderId,
      orderNumber: dispute.order.number,
      totalPaisa: dispute.order.totalPaisa,
      seller: { id: dispute.order.seller.id, handle: dispute.order.seller.handle },
      reason: dispute.reason,
      description: dispute.description,
      sellerResponse: dispute.sellerResponse,
      status: dispute.status,
      deadlineAt: dispute.deadlineAt,
      overdue:
        dispute.deadlineAt.getTime() < Date.now() &&
        (dispute.status === 'open' || dispute.status === 'under_review'),
      decisionNote: dispute.decisionNote,
      decidedAt: dispute.decidedAt,
      createdAt: dispute.createdAt,
      // Private originals, short-lived signed URLs (evidence is never public).
      evidence: await Promise.all(
        media.map(async (m) => ({
          id: m.id,
          status: m.status,
          durationMs: m.durationMs,
          url: await this.storage.presignPrivateDownload(m.originalKey, 900),
        })),
      ),
    };
  }
}
