import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { OrderStateService } from './order-state.service.js';

const BATCH = 100;

/**
 * Safety net behind the queue: PostgreSQL `release_at` / `payment_expires_at` are the
 * source of truth. Runs every minute (and whenever a delayed job fires); each order is
 * transitioned in its own transaction, and the optimistic lock makes overlaps harmless.
 */
@Injectable()
export class OrderSweeper {
  private readonly logger = new Logger(OrderSweeper.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly states: OrderStateService,
  ) {}

  async sweep(): Promise<{ released: number; expired: number }> {
    const now = new Date();
    const due = await this.db.order.findMany({
      where: { state: 'DELIVERED', releaseAt: { lte: now } },
      select: { id: true },
      take: BATCH,
    });
    const unpaid = await this.db.order.findMany({
      where: {
        state: { in: ['CREATED', 'PAYMENT_PENDING'] },
        paymentMethod: { not: 'cod' },
        paymentExpiresAt: { lte: now },
      },
      select: { id: true },
      take: BATCH,
    });

    let released = 0;
    let expired = 0;
    for (const { id } of due) {
      if (await this.attempt(id, () => this.states.apply(id, 'RELEASE', { type: 'system' }))) released++;
    }
    for (const { id } of unpaid) {
      // A payment still being verified must not be expired underneath the gateway.
      const inFlight = await this.db.paymentAttempt.count({
        where: { referenceId: id, status: { in: ['pending', 'ambiguous'] } },
      });
      if (inFlight) continue;
      if (
        await this.attempt(id, () =>
          this.states.apply(
            id,
            'PAYMENT_EXPIRED',
            { type: 'system' },
            { reason: 'Payment not completed in time' },
          ),
        )
      ) {
        expired++;
      }
    }
    return { released, expired };
  }

  /** Release one order if it is due (delayed-job path). */
  async releaseIfDue(orderId: string): Promise<void> {
    const order = await this.db.order.findUnique({
      where: { id: orderId },
      select: { state: true, releaseAt: true },
    });
    if (order?.state === 'DELIVERED' && order.releaseAt && order.releaseAt <= new Date()) {
      await this.attempt(orderId, () => this.states.apply(orderId, 'RELEASE', { type: 'system' }));
    }
  }

  private async attempt(orderId: string, fn: () => Promise<unknown>): Promise<boolean> {
    try {
      await fn();
      return true;
    } catch (error) {
      this.logger.warn(`order ${orderId}: ${(error as Error).message}`);
      return false;
    }
  }
}
