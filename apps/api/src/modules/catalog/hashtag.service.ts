import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient, type TxClient } from '@pikzu/db';
import type { AuthUser } from '../identity/decorators.js';
import { extractHashtags, suggestHashtags } from './hashtags.js';
import { ListingPresenter } from './listing.presenter.js';

const live = Prisma.sql`l.status = 'active' AND l.moderation_status = 'approved'`;

/** Hashtags: written with the listing, trending by recent use, one page per tag. */
@Injectable()
export class HashtagService {
  constructor(
    private readonly db: PrismaClient,
    private readonly presenter: ListingPresenter,
  ) {}

  /**
   * Replaces a listing's tags with the ones in its title and description plus the free [extra]
   * tags (inside the caller's tx).
   */
  async sync(
    tx: TxClient,
    listingId: string,
    title: string,
    description: string,
    extra: string[] = [],
  ): Promise<void> {
    const tags = extractHashtags(title, description, ...extra.map((t) => `#${t.replace(/^#+/, '')}`));
    await tx.listingHashtag.deleteMany({ where: { listingId } });
    // +1 ms per tag so cards list them in the order written (one insert gives them all one timestamp).
    const now = Date.now();
    if (tags.length) {
      await tx.listingHashtag.createMany({
        data: tags.map((tag, i) => ({ listingId, tag, createdAt: new Date(now + i) })),
      });
    }
  }

  /**
   * Recent uses weigh three times as much as all-time uses; only live listings count. With a
   * category, only that category's listings (a category page's Hashtags tab).
   */
  async trending(limit = 20, category?: string) {
    const rows = await this.db.$queryRaw<{ tag: string; count: number }[]>`
      SELECT lh.tag, count(*)::int AS count
      FROM listing_hashtags lh JOIN listings l ON l.id = lh.listing_id
      WHERE ${live} ${category ? Prisma.sql`AND l.category_slug = ${category}` : Prisma.empty}
      GROUP BY lh.tag
      ORDER BY (count(*) FILTER (WHERE lh.created_at > now() - interval '7 days')) * 3 + count(*) DESC, lh.tag
      LIMIT ${Math.min(Math.max(limit, 1), 50)}`;
    return rows;
  }

  async listings(tag: string, viewer: AuthUser | undefined, limit = 20, offset = 0) {
    const t = tag.normalize('NFKC').toLowerCase().replace(/^#/, '');
    const rows = await this.db.$queryRaw<{ id: string }[]>`
      SELECT l.id::text AS id FROM listing_hashtags lh JOIN listings l ON l.id = lh.listing_id
      WHERE lh.tag = ${t} AND ${live}
      ORDER BY l.published_at DESC, l.id LIMIT ${limit} OFFSET ${offset}`;
    const [counted] = await this.db.$queryRaw<{ total: number }[]>`
      SELECT count(*)::int AS total FROM listing_hashtags lh JOIN listings l ON l.id = lh.listing_id
      WHERE lh.tag = ${t} AND ${live}`;
    return {
      tag: t,
      items: await this.presenter.cards(
        rows.map((r) => r.id),
        viewer?.id,
      ),
      total: counted?.total ?? 0,
    };
  }

  /** Tags that start with [q] (any leading # ignored), most used first; trending when empty. */
  async search(q: string, limit = 8) {
    const prefix = q.normalize('NFKC').toLowerCase().replace(/^#+/, '').trim();
    if (!prefix) return this.trending(limit);
    return this.db.$queryRaw<{ tag: string; count: number }[]>`
      SELECT lh.tag, count(*)::int AS count
      FROM listing_hashtags lh JOIN listings l ON l.id = lh.listing_id
      WHERE ${live} AND lh.tag LIKE ${prefix.replace(/[\\%_]/g, '\\$&') + '%'}
      GROUP BY lh.tag ORDER BY count(*) DESC, lh.tag
      LIMIT ${Math.min(Math.max(limit, 1), 20)}`;
  }

  /** The free tags of a listing: its tags that its text alone doesn't produce. */
  async freeTags(listingId: string, title: string, description: string): Promise<string[]> {
    const fromText = new Set(extractHashtags(title, description));
    const rows = await this.db.listingHashtag.findMany({ where: { listingId }, select: { tag: true } });
    return rows.map((r) => r.tag).filter((t) => !fromText.has(t));
  }

  async suggest(title: string, category?: string) {
    const popular = (await this.trending(5)).map((r) => r.tag);
    return suggestHashtags(title, category, popular);
  }
}
