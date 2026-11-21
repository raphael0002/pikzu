import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  Ip,
  Param,
  ParseUUIDPipe,
  Patch,
  Post,
  Put,
  Query,
} from '@nestjs/common';
import { UnifiedSearch } from './unified-search.js';
import { BookLookup } from './book-lookup.js';
import { RouteConfig } from '@nestjs/platform-fastify';
import { ListingArchive } from './listing-archive.js';
import { HashtagService } from './hashtag.service.js';
import { ApiTags } from '@nestjs/swagger';
import { CurrentUser, OptionalUser, Public, type AuthUser } from '../identity/decorators.js';
import {
  CreateListingDto,
  CreateSellerDto,
  FeedQueryDto,
  HandleQueryDto,
  MapQueryDto,
  SearchQueryDto,
  UnifiedSearchQueryDto,
  SuggestQueryDto,
  NotInterestedDto,
  UpdateListingDto,
  UpdateSellerDto,
  ViewEventDto,
} from './catalog.dto.js';
import { CategoryService } from './category.service.js';
import { FeedService } from './feed.service.js';
import { ListingService } from './listing.service.js';
import { SellerService } from './seller.service.js';
import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

class PhotoSearchDto extends createZodDto(z.object({ image: z.string().min(100).max(1_500_000) })) {}
class InterestsDto extends createZodDto(
  z.object({ categories: z.array(z.string().min(1).max(60)).max(12) }),
) {}

class LimitQuery extends createZodDto(
  z.object({ limit: z.coerce.number().int().min(1).max(20).default(10) }),
) {}
class SponsoredQuery extends createZodDto(
  z.object({
    limit: z.coerce.number().int().min(1).max(6).default(3),
    category: z.string().trim().max(60).optional(),
  }),
) {}

@ApiTags('catalog')
@Controller()
export class CatalogController {
  constructor(
    private readonly categories: CategoryService,
    private readonly sellers: SellerService,
    private readonly listings: ListingService,
    private readonly feeds: FeedService,
    private readonly tags: HashtagService,
    private readonly archive: ListingArchive,
    private readonly books: BookLookup,
    private readonly unified: UnifiedSearch,
  ) {}

  // ---- categories --------------------------------------------------------
  @Public()
  @Get('categories')
  async listCategories() {
    const [list, showcase] = await Promise.all([this.categories.listActive(), this.categories.showcase()]);
    return list.map((c) => ({
      ...this.categories.present(c),
      ...(showcase.get(c.slug) ?? { liveCount: 0, covers: [] }),
    }));
  }

  @Public()
  @Get('categories/:slug')
  async category(@Param('slug') slug: string) {
    return this.categories.present(await this.categories.getActive(slug));
  }

  /** Book details for a scanned ISBN (fills the sell form). */
  @Get('books/isbn/:isbn')
  @RouteConfig({ rateLimit: { max: 30, timeWindow: '1 minute' } })
  bookByIsbn(@Param('isbn') isbn: string) {
    return this.books.byIsbn(isbn.slice(0, 20));
  }

  // ---- sellers & shops ---------------------------------------------------
  /** Shop setup: is this handle free, plus suggestions from the shop name. */
  @Get('sellers/handles')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  handleSuggestions(@Query() query: HandleQueryDto) {
    return this.sellers.handleSuggestions(query.name, query.city, query.handle);
  }

  @Post('sellers')
  createSeller(@CurrentUser() user: AuthUser, @Body() dto: CreateSellerDto) {
    return this.sellers.create(user, dto);
  }

  @Get('sellers/me')
  mySellerProfile(@CurrentUser() user: AuthUser) {
    return this.sellers.me(user);
  }

  @Patch('sellers/me')
  updateSeller(@CurrentUser() user: AuthUser, @Body() dto: UpdateSellerDto) {
    return this.sellers.update(user, dto);
  }

  /** "Shops to follow" (by interests when signed in, else popular). Before shops/:handle. */
  @Public()
  @Get('shops/suggested')
  async suggestedShops(@Query() q: LimitQuery, @OptionalUser() viewer?: AuthUser) {
    const interests = viewer ? (await this.feeds.interests(viewer)).categories : [];
    return { items: await this.unified.suggestedShops(viewer?.id, interests, q.limit) };
  }

  /** Boosted listings for native Sponsored tiles in web grids. */
  @Public()
  @Get('ads/sponsored')
  sponsored(@Query() q: SponsoredQuery, @OptionalUser() viewer?: AuthUser) {
    return this.feeds.sponsoredGrid(viewer, q.limit, q.category);
  }

  @Public()
  @Get('shops/:handle')
  shop(@Param('handle') handle: string, @OptionalUser() viewer?: AuthUser) {
    return this.sellers.shop(handle, viewer?.id);
  }

  @Public()
  @Get('shops/:handle/listings/:slug')
  listingBySlug(
    @Param('handle') handle: string,
    @Param('slug') slug: string,
    @OptionalUser() viewer?: AuthUser,
  ) {
    return this.listings.bySlug(handle, slug, viewer);
  }

  @Post('shops/:handle/follow')
  @HttpCode(204)
  follow(@CurrentUser() user: AuthUser, @Param('handle') handle: string) {
    return this.sellers.follow(user, handle, true);
  }

  @Delete('shops/:handle/follow')
  @HttpCode(204)
  unfollow(@CurrentUser() user: AuthUser, @Param('handle') handle: string) {
    return this.sellers.follow(user, handle, false);
  }

  // ---- listings ----------------------------------------------------------
  @Post('listings')
  createListing(@CurrentUser() user: AuthUser, @Body() dto: CreateListingDto) {
    return this.listings.create(user, dto);
  }

  @Get('listings/mine')
  myListings(@CurrentUser() user: AuthUser) {
    return this.listings.mine(user);
  }

  /** Listings the seller deleted in the last 30 days, with when each will be purged. */
  @Get('listings/archived')
  archivedListings(@CurrentUser() user: AuthUser) {
    return this.archive.archived(user);
  }

  @Post('listings/:id/restore')
  @HttpCode(200)
  restoreListing(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.archive.restore(user, id);
  }

  /** The viewer's wishlist, newest save first. */
  @Get('listings/saved')
  savedListings(@CurrentUser() user: AuthUser) {
    return this.listings.saved(user);
  }

  @Public()
  @Get('listings/:id')
  listing(@Param('id', ParseUUIDPipe) id: string, @OptionalUser() viewer?: AuthUser) {
    return this.listings.detail(id, viewer);
  }

  @Patch('listings/:id')
  updateListing(
    @CurrentUser() user: AuthUser,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: UpdateListingDto,
  ) {
    return this.listings.update(user, id, dto);
  }

  @Delete('listings/:id')
  @HttpCode(204)
  removeListing(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.remove(user, id);
  }

  @Post('listings/:id/save')
  @HttpCode(204)
  save(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.save(user, id, true);
  }

  @Delete('listings/:id/save')
  @HttpCode(204)
  unsave(@CurrentUser() user: AuthUser, @Param('id', ParseUUIDPipe) id: string) {
    return this.listings.save(user, id, false);
  }

  @Public()
  @Post('listings/:id/views')
  @RouteConfig({ rateLimit: { max: 120, timeWindow: '1 minute' } })
  @HttpCode(204)
  view(
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: ViewEventDto,
    @Ip() ip: string,
    @OptionalUser() viewer?: AuthUser,
  ) {
    return this.listings.recordView(id, viewer?.id ?? `ip:${ip}`, viewer?.id, dto);
  }

  // ---- cold start ----------------------------------------------------------
  @Get('me/interests')
  interests(@CurrentUser() user: AuthUser) {
    return this.feeds.interests(user);
  }

  @Put('me/interests')
  @HttpCode(204)
  setInterests(@CurrentUser() user: AuthUser, @Body() dto: InterestsDto) {
    return this.feeds.setInterests(user, dto.categories);
  }

  /** Search by photo: base64 JPEG/PNG/WebP (resized by the app, max ~1 MB). */
  @Public()
  @Post('search/photo')
  @RouteConfig({ rateLimit: { max: 10, timeWindow: '1 minute' } })
  @HttpCode(200)
  searchByPhoto(@Body() dto: PhotoSearchDto, @OptionalUser() viewer?: AuthUser) {
    return this.feeds.searchByPhoto(viewer, dto.image);
  }

  /** Visually similar items (for "More like this" on the item page). */
  @Public()
  @Get('listings/:id/similar')
  similar(@Param('id', ParseUUIDPipe) id: string, @OptionalUser() viewer?: AuthUser) {
    return this.feeds.similar(viewer, id);
  }

  /** Deals: sales ending within 3 days, the soonest first (Explore "Ending soon"). */
  @Public()
  @Get('deals')
  deals(@OptionalUser() viewer?: AuthUser) {
    return this.feeds.deals(viewer);
  }

  // ---- discovery ---------------------------------------------------------
  @Public()
  @Get('feed')
  feed(@Query() query: FeedQueryDto, @OptionalUser() viewer?: AuthUser) {
    return this.feeds.feed(viewer, query);
  }

  @Public()
  @Get('map')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  map(@Query() query: MapQueryDto, @OptionalUser() viewer?: AuthUser) {
    return this.feeds.map(viewer, query);
  }

  /** Unified search: Top, Shops, Videos and Hashtags tabs. */
  @Public()
  @Get('search/all')
  @RouteConfig({ rateLimit: { max: 60, timeWindow: '1 minute' } })
  searchAll(@Query() query: UnifiedSearchQueryDto, @OptionalUser() viewer?: AuthUser) {
    const { q, tab, limit, offset, ...filters } = query;
    return this.unified.search(viewer, q, tab, limit, offset, filters);
  }

  @Public()
  @Get('search')
  search(@Query() query: SearchQueryDto, @OptionalUser() viewer?: AuthUser) {
    return this.feeds.searchListings(viewer, query);
  }

  /** "Not interested": hide this item, its seller or its category from my feed for 7 days. */
  @Post('feed/not-interested')
  @HttpCode(204)
  async notInterested(@CurrentUser() user: AuthUser, @Body() dto: NotInterestedDto) {
    await this.feeds.notInterested(user, dto.listingId, dto.reason);
  }

  @Public()
  @Get('hashtags/trending')
  trendingHashtags(@Query('limit') limit?: string) {
    return this.tags.trending(Number(limit) || 20);
  }

  /** Existing tags matching what the seller types, with how many live listings use each. */
  @Public()
  @Get('hashtags/search')
  searchHashtags(@Query('q') q = '') {
    return this.tags.search(q.slice(0, 40));
  }

  /** Tags to offer while listing (brand, product name, category, trending). */
  @Public()
  @Get('hashtags/suggest')
  suggestHashtags(@Query('title') title = '', @Query('category') category?: string) {
    return this.tags.suggest(title.slice(0, 120), category?.slice(0, 60));
  }

  @Public()
  @Get('hashtags/:tag/listings')
  hashtagListings(
    @Param('tag') tag: string,
    @OptionalUser() viewer?: AuthUser,
    @Query('offset') offset?: string,
  ) {
    return this.tags.listings(tag.slice(0, 40), viewer, 20, Math.max(Number(offset) || 0, 0));
  }

  /** Typeahead: popular queries, listings, shops and the likely category for a prefix. */
  @Public()
  @Get('search/suggest')
  suggest(@Query() query: SuggestQueryDto, @OptionalUser() viewer?: AuthUser) {
    return this.feeds.suggest(query.q, viewer);
  }
}
