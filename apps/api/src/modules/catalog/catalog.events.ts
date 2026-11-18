import { SemanticIndex } from './semantic.js';
import { Injectable, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { Outbox } from '../../platform/outbox/outbox.js';
import { SearchService } from '../../platform/search/search.service.js';
import { MODERATION_DECIDED } from '../trust-safety/moderation.service.js';
import { LISTING_EVENTS, ListingService } from './listing.service.js';

/** Reacts to outbox events: publishing gates and the search index. All handlers are idempotent. */
@Injectable()
export class CatalogEvents implements OnModuleInit {
  constructor(
    private readonly db: PrismaClient,
    private readonly outbox: Outbox,
    private readonly listings: ListingService,
    private readonly search: SearchService,
    private readonly semantic: SemanticIndex,
  ) {}

  onModuleInit(): void {
    this.outbox.on('media.ready', async ({ aggregateId }) => {
      const listing = await this.db.listing.findUnique({
        where: { mediaAssetId: aggregateId },
        select: { id: true },
      });
      if (listing) await this.listings.tryPublish(listing.id);
    });

    this.outbox.on('media.rejected', async ({ aggregateId, payload }) => {
      const listing = await this.db.listing.findUnique({
        where: { mediaAssetId: aggregateId },
        select: { id: true },
      });
      if (listing)
        await this.listings.takeDown(listing.id, `Clip rejected: ${String(payload.reason ?? 'invalid')}`);
    });

    this.outbox.on(MODERATION_DECIDED, async ({ aggregateId, payload }) => {
      if (payload.status === 'approved') await this.listings.tryPublish(aggregateId);
      else await this.listings.takeDown(aggregateId, 'Rejected by moderation');
    });

    for (const topic of [
      LISTING_EVENTS.published,
      LISTING_EVENTS.updated,
      LISTING_EVENTS.removed,
      'listing.sold',
    ]) {
      this.outbox.on(topic, ({ aggregateId }) => this.syncSearch(aggregateId));
    }
    // Embeddings, transcript and on-screen text (ML sidecar; skipped when it's off).
    for (const topic of [LISTING_EVENTS.published, LISTING_EVENTS.updated]) {
      this.outbox.on(topic, ({ aggregateId }) => this.semantic.index(aggregateId));
    }
  }

  /** Index active listings, drop everything else. */
  private async syncSearch(listingId: string): Promise<void> {
    const listing = await this.db.listing.findUnique({
      where: { id: listingId },
      include: { seller: { select: { handle: true } }, hashtags: { select: { tag: true } } },
    });
    if (!listing || listing.status !== 'active' || listing.moderationStatus !== 'approved') {
      await this.search.remove(listingId);
      return;
    }
    const specs = (listing.specs ?? {}) as Record<string, unknown>;
    const text = (key: string) => (typeof specs[key] === 'string' ? (specs[key] as string) : null);
    await this.search.upsert([
      {
        id: listing.id,
        title: listing.title,
        description: listing.description,
        categorySlug: listing.categorySlug,
        sellerId: listing.sellerId,
        sellerHandle: listing.seller.handle,
        city: listing.city,
        pricePaisa: listing.pricePaisa,
        brand: text('brand'),
        size: text('size'),
        condition: text('condition'),
        publishedAt: (listing.publishedAt ?? listing.createdAt).getTime(),
        hashtags: listing.hashtags.map((h) => h.tag),
        spoken: [listing.transcript, listing.screenText].filter(Boolean).join(' '),
      },
    ]);
  }
}
