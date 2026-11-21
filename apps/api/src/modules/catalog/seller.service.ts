import { ConflictException, ForbiddenException, Injectable, NotFoundException } from '@nestjs/common';
import { HANDLE_RE, handleCandidates, impersonates } from './seller-handles.js';
import { CloudinaryImages } from '../../platform/storage/cloudinary-images.js';
import { PrismaClient } from '@pikzu/db';
import type { AuthUser } from '../identity/decorators.js';
import type { CreateSellerDto, UpdateSellerDto } from './catalog.dto.js';
import { isVerifiedSeller, ListingPresenter, trustBadge } from './listing.presenter.js';

const RESERVED_HANDLES = new Set([
  'admin',
  'pikzu',
  'support',
  'help',
  'api',
  'www',
  'shop',
  'shops',
  'me',
  'settings',
  'search',
]);

@Injectable()
export class SellerService {
  constructor(
    private readonly db: PrismaClient,
    private readonly presenter: ListingPresenter,
    private readonly images: CloudinaryImages,
  ) {}

  /**
   * Handle help for shop setup: whether [handle] is free, and up to four free, professional
   * suggestions built from the shop name (and city).
   */
  async handleSuggestions(name: string, city?: string, handle?: string) {
    const wanted = handle?.trim().toLowerCase();
    const ideas = handleCandidates(name, city).filter((h) => !RESERVED_HANDLES.has(h));
    const pool = [...new Set([...(wanted ? [wanted] : []), ...ideas])];
    const taken = new Set(
      (await this.db.seller.findMany({ where: { handle: { in: pool } }, select: { handle: true } })).map(
        (s) => s.handle,
      ),
    );
    const available = wanted
      ? HANDLE_RE.test(wanted) && !RESERVED_HANDLES.has(wanted) && !impersonates(wanted) && !taken.has(wanted)
      : undefined;
    return { available, suggestions: ideas.filter((h) => !taken.has(h)).slice(0, 4) };
  }

  async create(user: AuthUser, dto: CreateSellerDto) {
    if (RESERVED_HANDLES.has(dto.handle) || impersonates(dto.handle)) {
      throw new ConflictException({ message: 'Handle is not available', code: 'HANDLE_TAKEN' });
    }
    if (await this.db.seller.findUnique({ where: { userId: user.id }, select: { id: true } })) {
      throw new ConflictException({ message: 'You already have a seller profile', code: 'SELLER_EXISTS' });
    }
    return this.db.$transaction(async (tx) => {
      const seller = await tx.seller.create({
        data: {
          userId: user.id,
          handle: dto.handle,
          displayName: dto.displayName,
          type: dto.type,
          city: dto.city,
          bio: dto.bio ?? null,
          ecomListingNo: dto.ecomListingNo ?? null,
          panVat: dto.panVat ?? null,
        },
      });
      if (dto.location) {
        await tx.$executeRaw`UPDATE sellers SET location = ST_SetSRID(ST_MakePoint(${dto.location.lng}, ${dto.location.lat}), 4326) WHERE id = ${seller.id}::uuid`;
      }
      return this.presentOwn(seller);
    });
  }

  async me(user: AuthUser) {
    return this.presentOwn(await this.requireSeller(user));
  }

  async update(user: AuthUser, dto: UpdateSellerDto) {
    const seller = await this.requireSeller(user);
    if (dto.avatarUrl) this.images.assertOwned([dto.avatarUrl], user.id, 'shop');
    const { location, ...fields } = dto;
    const updated = await this.db.$transaction(async (tx) => {
      const row = await tx.seller.update({ where: { id: seller.id }, data: fields });
      if (location) {
        await tx.$executeRaw`UPDATE sellers SET location = ST_SetSRID(ST_MakePoint(${location.lng}, ${location.lat}), 4326) WHERE id = ${seller.id}::uuid`;
      }
      return row;
    });
    return this.presentOwn(updated);
  }

  async shop(handle: string, viewerId?: string) {
    const seller = await this.db.seller.findUnique({
      where: { handle: handle.toLowerCase() },
      include: { _count: { select: { followers: true } } },
    });
    if (!seller || seller.suspendedAt) throw new NotFoundException();
    const listingIds = await this.db.listing.findMany({
      where: {
        sellerId: seller.id,
        status: { in: ['active', 'reserved', 'sold'] },
        moderationStatus: 'approved',
      },
      orderBy: { publishedAt: 'desc' },
      take: 60,
      select: { id: true },
    });
    const views = await this.db.listing.aggregate({
      where: { sellerId: seller.id },
      _sum: { viewCount: true },
    });
    // Reach across the shop: distinct people who played any of its items. Plays from before
    // viewer tracking have no rows, so never report less than the best single item's reach.
    const [reach] = await this.db.$queryRaw<{ n: number }[]>`
      SELECT GREATEST(
        (SELECT count(DISTINCT v.viewer_key) FROM listing_viewers v
           JOIN listings l ON l.id = v.listing_id WHERE l.seller_id = ${seller.id}::uuid),
        (SELECT coalesce(max(unique_viewers), 0) FROM listings WHERE seller_id = ${seller.id}::uuid)
      )::int AS n`;
    const following = viewerId
      ? Boolean(
          await this.db.follow.findUnique({
            where: { followerUserId_sellerId: { followerUserId: viewerId, sellerId: seller.id } },
          }),
        )
      : false;
    return {
      id: seller.id,
      handle: seller.handle,
      displayName: seller.displayName,
      avatarUrl: seller.avatarUrl,
      bio: seller.bio,
      type: seller.type,
      city: seller.city,
      badge: trustBadge(seller.trustScore, seller.completedOrders),
      verified: isVerifiedSeller(seller),
      isPro: seller.isPro,
      completedOrders: seller.completedOrders,
      followers: seller._count.followers,
      /** Plays across all the shop's listings. */
      views: views._sum.viewCount ?? 0,
      /** Distinct people who played any of them. */
      viewers: reach?.n ?? 0,
      following,
      // E-commerce Act disclosure for registered shops.
      ...(seller.type === 'shop' ? { ecomListingNo: seller.ecomListingNo, panVat: seller.panVat } : {}),
      listings: await this.presenter.cards(
        listingIds.map((l) => l.id),
        viewerId,
        undefined,
        { status: { in: ['active', 'reserved', 'sold'] }, moderationStatus: 'approved' },
      ),
    };
  }

  async follow(user: AuthUser, handle: string, follow: boolean): Promise<void> {
    const seller = await this.db.seller.findUnique({
      where: { handle: handle.toLowerCase() },
      select: { id: true, userId: true },
    });
    if (!seller) throw new NotFoundException();
    if (seller.userId === user.id)
      throw new ForbiddenException({ message: 'You cannot follow yourself', code: 'SELF_FOLLOW' });
    if (follow) {
      await this.db.follow.createMany({
        data: [{ followerUserId: user.id, sellerId: seller.id }],
        skipDuplicates: true,
      });
    } else {
      await this.db.follow.deleteMany({ where: { followerUserId: user.id, sellerId: seller.id } });
    }
  }

  async requireSeller(user: AuthUser) {
    const seller = await this.db.seller.findUnique({ where: { userId: user.id } });
    if (!seller)
      throw new ForbiddenException({
        message: 'Create a seller profile first',
        code: 'SELLER_PROFILE_REQUIRED',
      });
    if (seller.suspendedAt)
      throw new ForbiddenException({ message: 'Seller account suspended', code: 'SELLER_SUSPENDED' });
    return seller;
  }

  private presentOwn(seller: Awaited<ReturnType<PrismaClient['seller']['findUniqueOrThrow']>>) {
    return {
      id: seller.id,
      handle: seller.handle,
      displayName: seller.displayName,
      avatarUrl: seller.avatarUrl,
      bio: seller.bio,
      type: seller.type,
      city: seller.city,
      ecomListingNo: seller.ecomListingNo,
      panVat: seller.panVat,
      kycStatus: seller.kycStatus,
      payoutMethod: seller.payoutMethod,
      isPro: seller.isPro,
      proUntil: seller.proUntil,
      acceptsCod: seller.acceptsCod,
      trustScore: seller.trustScore,
      badge: trustBadge(seller.trustScore, seller.completedOrders),
      completedOrders: seller.completedOrders,
      listingLimit: seller.listingLimit,
      payoutHoldDays: seller.payoutHoldDays,
    };
  }
}
