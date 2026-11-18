import { Injectable } from '@nestjs/common';
import { Prisma, PrismaClient } from '@pikzu/db';
import { StorageService } from '../../platform/storage/storage.service.js';
import type { AuthUser } from '../identity/decorators.js';
import type { SearchQueryDto } from './catalog.dto.js';
import { FeedService } from './feed.service.js';
import { HashtagService } from './hashtag.service.js';

export interface ShopHit {
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  city: string | null;
  verified: boolean;
  followers: number;
  liveListings: number;
  following: boolean;
}

/** Escapes LIKE wildcards so "50%" means the text. */
const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => `\\${c}`);

/**
 * One search box for everything, like TikTok and Instagram: shops (by username and name),
 * videos (the listing search, plus items from the shops that matched) and hashtags. "Top"
 * mixes the best of each; the other tabs page through one kind.
 */
@Injectable()
export class UnifiedSearch {
  constructor(
    private readonly db: PrismaClient,
    private readonly feeds: FeedService,
    private readonly tags: HashtagService,
    private readonly storage: StorageService,
  ) {}

  /**
   * Shops matching [q]: exact username first, then usernames and names that start with it,
   * contain it, or are close to it (typos), then by followers. "@qa" searches usernames.
   */
  async shops(
    q: string,
    viewerId: string | undefined,
    limit: number,
    offset = 0,
  ): Promise<{ items: ShopHit[]; total: number }> {
    const term = q.trim().replace(/^@+/, '').toLowerCase();
    // One character matches nearly every shop: not useful, and expensive.
    if (term.length < 2) return { items: [], total: 0 };
    const handleTerm = term.replace(/\s+/g, '_');
    const like = `%${likeEscape(term)}%`;
    const handleLike = `%${likeEscape(handleTerm)}%`;
    const prefix = `${likeEscape(handleTerm)}%`;
    const where = Prisma.sql`s.suspended_at IS NULL AND (
      s.handle LIKE ${handleLike} OR lower(s.display_name) LIKE ${like}
      OR similarity(s.handle, ${handleTerm}) >= 0.3 OR word_similarity(${term}, lower(s.display_name)) >= 0.45)`;
    const [rows, [count]] = await Promise.all([
      this.db.$queryRaw<
        {
          id: string;
          handle: string;
          display_name: string;
          avatar_url: string | null;
          city: string | null;
          kyc_status: string;
          followers: number;
          live: number;
          following: boolean;
        }[]
      >`
        SELECT s.id::text, s.handle, s.display_name, s.avatar_url, s.city, s.kyc_status::text,
          (SELECT count(*)::int FROM follows f WHERE f.seller_id = s.id) AS followers,
          (SELECT count(*)::int FROM listings l WHERE l.seller_id = s.id AND l.status = 'active') AS live,
          ${viewerId ? Prisma.sql`EXISTS (SELECT 1 FROM follows f WHERE f.seller_id = s.id AND f.follower_user_id = ${viewerId})` : Prisma.sql`false`} AS following
        FROM sellers s
        WHERE ${where}
        ORDER BY
          (s.handle = ${handleTerm}) DESC,
          (s.handle LIKE ${prefix} OR lower(s.display_name) LIKE ${`${likeEscape(term)}%`}) DESC,
          greatest(similarity(s.handle, ${handleTerm}), word_similarity(${term}, lower(s.display_name))) DESC,
          followers DESC, s.handle
        LIMIT ${limit} OFFSET ${offset}`,
      this.db.$queryRaw<{ n: number }[]>`SELECT count(*)::int AS n FROM sellers s WHERE ${where}`,
    ]);
    return {
      total: count?.n ?? 0,
      items: rows.map((r) => ({
        handle: r.handle,
        displayName: r.display_name,
        avatarUrl:
          r.avatar_url && !r.avatar_url.startsWith('http')
            ? this.storage.publicUrl(r.avatar_url)
            : r.avatar_url,
        city: r.city,
        verified: r.kyc_status === 'verified',
        followers: r.followers,
        liveListings: r.live,
        following: r.following,
      })),
    };
  }

  async search(
    viewer: AuthUser | undefined,
    q: string,
    tab: 'top' | 'shops' | 'videos' | 'hashtags',
    limit: number,
    offset: number,
  ) {
    const query = q.trim().slice(0, 80);
    if (!query) return { tab, shops: [], videos: [], hashtags: [], total: 0 };
    const videos = (lim: number, off: number) =>
      this.feeds.searchListings(viewer, {
        q: query,
        limit: lim,
        offset: off,
        sort: 'relevance',
      } as SearchQueryDto);
    if (tab === 'shops') {
      const page = await this.shops(query, viewer?.id, limit, offset);
      return { tab, shops: page.items, videos: [], hashtags: [], total: page.total };
    }
    if (tab === 'videos') {
      const page = await this.withShopItems(viewer, query, await videos(limit, offset), offset === 0);
      return { tab, shops: [], videos: page.items, hashtags: [], total: page.total };
    }
    if (tab === 'hashtags') {
      const tags = await this.tags.search(query.replace(/^#+/, ''), Math.min(limit, 20));
      return { tab, shops: [], videos: [], hashtags: tags, total: tags.length };
    }
    // Top: a few shops, the best videos (the matched shops' items included), and tags.
    const [shopPage, videoPage, tags] = await Promise.all([
      this.shops(query, viewer?.id, 5),
      videos(Math.min(limit, 20), 0),
      this.tags.search(query.replace(/^#+/, ''), 6),
    ]);
    const merged = await this.withShopItems(viewer, query, videoPage, true, shopPage.items);
    return {
      tab,
      shops: shopPage.items,
      videos: merged.items,
      hashtags: tags,
      total: shopPage.total + merged.total,
    };
  }

  /**
   * Searching a shop's name or username should also show its videos (TikTok shows a creator's
   * posts under their profile). Puts the best-matching shop's newest items after the first
   * few text matches, without duplicates.
   */
  private async withShopItems<T extends { id: string }>(
    viewer: AuthUser | undefined,
    query: string,
    page: { items: T[]; total: number },
    first: boolean,
    shops?: ShopHit[],
  ): Promise<{ items: T[]; total: number }> {
    if (!first) return page;
    const best = (shops ?? (await this.shops(query, viewer?.id, 1)).items)[0];
    if (!best) return page;
    const term = query.trim().replace(/^@+/, '').toLowerCase().replace(/\s+/g, '_');
    // Only when the query is clearly about the shop (its username or name contains it).
    if (
      !best.handle.includes(term) &&
      !best.displayName.toLowerCase().includes(query.trim().toLowerCase().replace(/^@+/, ''))
    ) {
      return page;
    }
    const rows = await this.db.listing.findMany({
      where: { seller: { handle: best.handle }, status: 'active', moderationStatus: 'approved' },
      orderBy: { publishedAt: 'desc' },
      take: 12,
      select: { id: true },
    });
    const have = new Set(page.items.map((i) => i.id));
    const extraIds = rows.map((r) => r.id).filter((id) => !have.has(id));
    if (!extraIds.length) return page;
    const extra = (await this.feeds.cardsFor(extraIds, viewer?.id)) as unknown as T[];
    return {
      items: [...page.items.slice(0, 4), ...extra, ...page.items.slice(4)],
      total: page.total + extra.length,
    };
  }
}
