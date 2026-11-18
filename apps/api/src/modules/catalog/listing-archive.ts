import { Injectable, Logger, NotFoundException } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { Outbox } from '../../platform/outbox/outbox.js';
import type { AuthUser } from '../identity/decorators.js';
import { LISTING_EVENTS } from './listing.service.js';
import { ListingPresenter } from './listing.presenter.js';

/** How long a deleted listing stays restorable in the seller's archive. */
export const ARCHIVE_DAYS = 30;
const DAY_MS = 86_400_000;

/**
 * Deleting a listing archives it: it leaves the feed, search and shop at once, the seller
 * can restore it for [ARCHIVE_DAYS], and after that the purge removes it for good.
 */
@Injectable()
export class ListingArchive {
  private readonly logger = new Logger(ListingArchive.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly presenter: ListingPresenter,
    private readonly outbox: Outbox,
  ) {}

  async archived(user: AuthUser) {
    const rows = await this.db.listing.findMany({
      where: { seller: { userId: user.id }, status: 'removed', archivedAt: { not: null } },
      orderBy: { archivedAt: 'desc' },
      select: { id: true, archivedAt: true },
      take: 200,
    });
    const cards = await this.presenter.cards(
      rows.map((r) => r.id),
      user.id,
      undefined,
      {},
    );
    const at = new Map(rows.map((r) => [r.id, r.archivedAt!]));
    return cards.map((card) => {
      const archivedAt = at.get(card.id)!;
      return { ...card, archivedAt, purgeAt: new Date(archivedAt.getTime() + ARCHIVE_DAYS * DAY_MS) };
    });
  }

  /** Back to how it was: live again if it had passed review, otherwise back in review. */
  async restore(user: AuthUser, listingId: string) {
    const listing = await this.db.listing.findFirst({
      where: {
        id: listingId,
        seller: { userId: user.id },
        status: 'removed',
        archivedAt: { gt: new Date(Date.now() - ARCHIVE_DAYS * DAY_MS) },
      },
    });
    if (!listing) throw new NotFoundException({ message: 'Nothing to restore', code: 'NOT_ARCHIVED' });
    const status =
      listing.statusBeforeArchive === 'active' && listing.moderationStatus === 'approved'
        ? 'active'
        : 'pending_review';
    await this.db.$transaction(async (tx) => {
      await tx.listing.update({
        where: { id: listingId },
        data: { status, archivedAt: null, statusBeforeArchive: null },
      });
      if (status === 'active')
        await this.outbox.publish(tx, LISTING_EVENTS.published, listingId, { listingId });
    });
    const [card] = await this.presenter.cards([listingId], user.id, undefined, {});
    return card!;
  }

  /**
   * Purges archives older than [ARCHIVE_DAYS]. A listing that appears on an order is kept
   * (orders and invoices must keep pointing at it) but is no longer restorable.
   */
  async purgeExpired(now = new Date()): Promise<number> {
    const expired = await this.db.listing.findMany({
      where: { status: 'removed', archivedAt: { lt: new Date(now.getTime() - ARCHIVE_DAYS * DAY_MS) } },
      select: { id: true, _count: { select: { orderItems: true } } },
      take: 500,
    });
    let purged = 0;
    for (const l of expired) {
      if (l._count.orderItems > 0) {
        await this.db.listing.update({ where: { id: l.id }, data: { archivedAt: null } });
        continue;
      }
      await this.db.listing.delete({ where: { id: l.id } });
      purged++;
    }
    if (purged) this.logger.log(`purged ${purged} archived listing(s)`);
    return purged;
  }
}
