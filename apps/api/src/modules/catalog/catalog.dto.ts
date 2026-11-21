import { createZodDto } from 'nestjs-zod';
import { z } from 'zod';

/** Rough bounding box of Nepal; rejects swapped or bogus coordinates. */
export const geoPoint = z.object({
  lat: z.number().min(26.3).max(30.5),
  lng: z.number().min(80).max(88.3),
});

const handle = z
  .string()
  .trim()
  .toLowerCase()
  .regex(/^[a-z0-9_]{3,24}$/, 'Use 3–24 letters, numbers or underscores');

export class CreateSellerDto extends createZodDto(
  z
    .object({
      handle,
      displayName: z.string().trim().min(2).max(60),
      type: z.enum(['individual', 'shop']),
      city: z.string().trim().min(2).max(60),
      bio: z.string().trim().max(300).optional(),
      location: geoPoint.optional(),
      ecomListingNo: z.string().trim().min(3).max(40).optional(),
      panVat: z
        .string()
        .regex(/^\d{9}$/, 'PAN/VAT is 9 digits')
        .optional(),
    })
    .refine((d) => d.type === 'individual' || (d.ecomListingNo && d.panVat), {
      message: 'Shops need their DoCSCP e-commerce listing number and PAN/VAT',
      path: ['ecomListingNo'],
    }),
) {}

export class UpdateSellerDto extends createZodDto(
  z.object({
    displayName: z.string().trim().min(2).max(60).optional(),
    bio: z.string().trim().max(300).optional(),
    city: z.string().trim().min(2).max(60).optional(),
    location: geoPoint.optional(),
    /** Shop logo/photo uploaded through /media/images/sign (purpose "shop"); null removes it. */
    avatarUrl: z.url().nullable().optional(),
    /** Take cash on delivery (Check-then-pay) on this shop's orders. */
    acceptsCod: z.boolean().optional(),
  }),
) {}

export class CreateListingDto extends createZodDto(
  z
    .object({
      categorySlug: z.string().min(1).max(60),
      title: z.string().trim().min(3).max(80),
      description: z.string().trim().max(1000).default(''),
      /** Deal: sale price (paisa, below pricePaisa) until saleEndsAt (open-ended when null). */
      salePricePaisa: z.number().int().min(100).max(1_000_000_000).nullable().optional(),
      negotiable: z.boolean().optional(),
      saleEndsAt: z.iso.datetime({ offset: true }).nullable().optional(),
      /** Free hashtags picked in the app ("fyp" or "#fyp"), on top of any #tags in the text. */
      hashtags: z.array(z.string().trim().min(1).max(31)).max(10).default([]),
      /** Rs 1 – Rs 1 crore, in paisa. */
      pricePaisa: z.number().int().min(100).max(1_000_000_000),
      specs: z.record(z.string(), z.unknown()),
      /** Proof clip; optional when the listing has photos instead. */
      mediaAssetId: z.uuid().optional(),
      city: z.string().trim().min(2).max(60),
      location: geoPoint.optional(),
      imei: z
        .string()
        .regex(/^\d{15}$/)
        .optional(),
      consignorId: z.uuid().optional(),
      consignorShareBps: z.number().int().min(0).max(10_000).optional(),
      /** Product photos uploaded to Cloudinary through /media/images/sign; the first is the cover. */
      images: z.array(z.url()).max(8).optional(),
    })
    .refine((d) => Boolean(d.mediaAssetId) || (d.images?.length ?? 0) > 0, {
      message: 'Add a video or at least one photo',
      path: ['images'],
    }),
) {}

export class UpdateListingDto extends createZodDto(
  z.object({
    title: z.string().trim().min(3).max(80).optional(),
    description: z.string().trim().max(1000).optional(),
    pricePaisa: z.number().int().min(100).max(1_000_000_000).optional(),
    specs: z.record(z.string(), z.unknown()).optional(),
    images: z.array(z.url()).max(8).optional(),
    /** Sale (discount) fields; null clears one. */
    salePricePaisa: z.number().int().min(100).max(1_000_000_000).nullable().optional(),
    negotiable: z.boolean().optional(),
    saleEndsAt: z.iso.datetime({ offset: true }).nullable().optional(),
    /** Replaces the free hashtags; omitted keeps them. */
    hashtags: z.array(z.string().trim().min(1).max(31)).max(10).optional(),
  }),
) {}

export class ViewEventDto extends createZodDto(
  z.object({ watchedMs: z.number().int().min(0).max(600_000), completed: z.boolean() }),
) {}

export class FeedQueryDto extends createZodDto(
  z.object({
    tab: z.enum(['for_you', 'nearby', 'following']).default('for_you'),
    category: z.string().max(60).optional(),
    cursor: z.string().max(120).optional(),
    limit: z.coerce.number().int().min(1).max(30).default(10),
    lat: z.coerce.number().min(26.3).max(30.5).optional(),
    lng: z.coerce.number().min(80).max(88.3).optional(),
  }),
) {}

export class HandleQueryDto extends createZodDto(
  z.object({
    name: z.string().trim().min(1).max(60),
    city: z.string().trim().max(40).optional(),
    handle: z.string().trim().max(24).optional(),
  }),
) {}

/** Items inside the visible map area, with the map screen's search and filters. */
export class MapQueryDto extends createZodDto(
  z
    .object({
      minLat: z.coerce.number().min(26).max(31),
      minLng: z.coerce.number().min(79.5).max(89),
      maxLat: z.coerce.number().min(26).max(31),
      maxLng: z.coerce.number().min(79.5).max(89),
      q: z.string().trim().max(80).optional(),
      category: z.string().max(60).optional(),
      /** Rupees, inclusive, on the price buyers pay now (sale price while a deal runs). */
      minPrice: z.coerce.number().int().min(0).max(100_000_000).optional(),
      maxPrice: z.coerce.number().int().min(0).max(100_000_000).optional(),
      sort: z.enum(['nearest', 'cheapest', 'newest']).default('nearest'),
      limit: z.coerce.number().int().min(1).max(100).default(60),
    })
    // Bounds above already cap the box at roughly all of Nepal.
    .refine((v) => v.minLat < v.maxLat && v.minLng < v.maxLng, { message: 'Empty map area' }),
) {}

export class SearchQueryDto extends createZodDto(
  z.object({
    q: z.string().trim().max(100).default(''),
    category: z.string().max(60).optional(),
    city: z.string().max(60).optional(),
    size: z.string().max(20).optional(),
    brand: z.string().max(60).optional(),
    condition: z.string().max(30).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc']).default('relevance'),
    limit: z.coerce.number().int().min(1).max(50).default(20),
    offset: z.coerce.number().int().min(0).max(1000).default(0),
  }),
) {}

/** One search box: shops, videos and hashtags in tabs. */
export class UnifiedSearchQueryDto extends createZodDto(
  z.object({
    q: z.string().trim().max(80).default(''),
    tab: z.enum(['top', 'shops', 'videos', 'hashtags']).default('top'),
    limit: z.coerce.number().int().min(1).max(40).default(20),
    offset: z.coerce.number().int().min(0).max(1000).default(0),
    // Item filters, applied to the Top and Videos tabs (same meaning as GET /search).
    category: z.string().max(60).optional(),
    city: z.string().max(60).optional(),
    size: z.string().max(20).optional(),
    brand: z.string().max(60).optional(),
    condition: z.string().max(30).optional(),
    minPrice: z.coerce.number().int().min(0).optional(),
    maxPrice: z.coerce.number().int().min(0).optional(),
    sort: z.enum(['relevance', 'newest', 'price_asc', 'price_desc']).default('relevance'),
  }),
) {}

export class SuggestQueryDto extends createZodDto(z.object({ q: z.string().max(60).default('') })) {}

export class NotInterestedDto extends createZodDto(
  z.object({ listingId: z.uuid(), reason: z.enum(['item', 'seller', 'category']).default('item') }),
) {}
