import { ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { AuditService } from '../../platform/audit/audit.service.js';
import type { AuthUser } from '../identity/decorators.js';

/**
 * Refund queue. These merchant products expose no public refund API, so finance executes
 * refunds in the gateway's merchant portal and records them here. The 7-day deadline
 * (ICT minimum standards) drives the ordering and the `overdue` flag.
 */
@Injectable()
export class RefundService {
  constructor(
    private readonly db: PrismaClient,
    private readonly audit: AuditService,
  ) {}

  async queue() {
    const refunds = await this.db.refund.findMany({
      where: { status: { in: ['pending', 'processing', 'failed'] } },
      orderBy: { dueBy: 'asc' },
      take: 200,
      include: {
        order: { select: { number: true } },
        paymentAttempt: { select: { gateway: true, gatewayRef: true } },
      },
    });
    const now = Date.now();
    return refunds.map((r) => ({
      id: r.id,
      orderId: r.orderId,
      orderNumber: r.order.number,
      amountPaisa: r.amountPaisa,
      reason: r.reason,
      status: r.status,
      gateway: r.paymentAttempt?.gateway ?? null,
      gatewayRef: r.paymentAttempt?.gatewayRef ?? null,
      dueBy: r.dueBy,
      overdue: r.dueBy.getTime() < now,
      failureReason: r.failureReason,
    }));
  }

  async complete(staff: AuthUser, refundId: string, gatewayRef: string, ip?: string) {
    const refund = await this.db.refund.findUnique({ where: { id: refundId } });
    if (!refund) throw new NotFoundException();
    if (refund.status === 'completed')
      throw new ConflictException({ message: 'Already refunded', code: 'REFUND_DONE' });
    const updated = await this.db.refund.update({
      where: { id: refundId },
      data: { status: 'completed', gatewayRef, completedAt: new Date(), failureReason: null },
    });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'refund.completed',
      targetType: 'refund',
      targetId: refundId,
      metadata: { gatewayRef, orderId: refund.orderId },
      ...(ip ? { ip } : {}),
    });
    return { id: updated.id, status: updated.status };
  }

  async fail(staff: AuthUser, refundId: string, reason: string, ip?: string) {
    const refund = await this.db.refund.findUnique({ where: { id: refundId } });
    if (!refund) throw new NotFoundException();
    await this.db.refund.update({
      where: { id: refundId },
      data: { status: 'failed', failureReason: reason },
    });
    await this.audit.record({
      actorUserId: staff.id,
      action: 'refund.failed',
      targetType: 'refund',
      targetId: refundId,
      metadata: { reason },
      ...(ip ? { ip } : {}),
    });
    return { id: refundId, status: 'failed' };
  }
}
