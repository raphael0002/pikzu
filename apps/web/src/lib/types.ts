/** Response shapes of the Pikzu API used by the web app. */
export type TrustBadge = 'top_seller' | 'trusted' | 'new';

export interface ListingCard {
  id: string;
  /** Served as a paid ad in the feed. */
  sponsored?: boolean;
  /** The viewer's own unpaid order holds this item: they can finish checkout. */
  pendingOrderId?: string;
  /** The seller accepts offers. */
  negotiable?: boolean;
  slug: string;
  title: string;
  description: string;
  categorySlug: string;
  specs: Record<string, unknown>;
  city: string | null;
  status: string;
  proofCode: string;
  saveCount: number;
  saved: boolean;
  pricePaisa: number;
  /** While a sale runs: what buyers pay (pricePaisa is then the was-price). */
  salePricePaisa: number | null;
  saleEndsAt: string | null;
  /** A sale ending within 3 days. */
  onDeal: boolean;
  protectionFeePaisa: number;
  deliveryFromPaisa: number;
  totalFromPaisa: number;
  distanceKm?: number;
  seller: {
    id: string;
    handle: string;
    displayName: string;
    avatarUrl?: string | null;
    type: string;
    badge: TrustBadge;
    verified: boolean;
    isPro: boolean;
    /** The viewer follows this shop. */
    following?: boolean;
    /** The viewer owns this listing. */
    mine?: boolean;
  };
  /** Photos (Cloudinary), first is the cover. */
  images?: string[];
  hashtags?: string[];
  /** First photo, else the clip poster. */
  cover?: string | null;
  /** Public promo codes usable on this item. */
  offers?: { code: string; label: string; byPikzu: boolean }[];
  views?: number;
  publishedAt?: string | null;
  /** Approximate pickup area (about 1 km precision). */
  area?: { lat: number; lng: number } | null;
  moderationStatus?: string;
  moderationReason?: string | null;
  media: {
    status: string;
    r1080: string | null;
    r720: string | null;
    r480: string | null;
    r240?: string | null;
    poster: string | null;
    blurhash: string | null;
    durationMs: number | null;
  } | null;
}

export interface Shop {
  id: string;
  handle: string;
  displayName: string;
  avatarUrl: string | null;
  bio: string | null;
  type: string;
  city: string | null;
  badge: TrustBadge;
  verified: boolean;
  isPro: boolean;
  completedOrders: number;
  followers: number;
  views: number;
  viewers: number;
  following: boolean;
  ecomListingNo?: string | null;
  panVat?: string | null;
  listings: ListingCard[];
}

export interface AppNotification {
  id: string;
  type: string;
  title: string;
  body: string;
  data: Record<string, unknown> | null;
  readAt: string | null;
  createdAt: string;
}

export interface FeedPage {
  items: ListingCard[];
  nextCursor: string | null;
}

export interface Me {
  id: string;
  hasPassword?: boolean;
  /** Set while a requested deletion is pending. */
  deletionScheduledFor?: string | null;
  email: string;
  name: string;
  emailVerified: boolean;
  roles: string[];
  buyer: { codEligible: boolean; trustScore: number; completedOrders: number };
  seller: {
    id: string;
    handle: string;
    displayName: string;
    type: string;
    kycStatus: string;
    isPro: boolean;
  } | null;
}

export interface Address {
  id: string;
  label: string;
  recipientName: string;
  phone: string;
  province: number;
  district: string;
  municipality: string;
  ward: number;
  tole: string;
  landmark: string;
  isDefault: boolean;
}

export interface Quote {
  itemPaisa: number;
  protectionFeePaisa: number;
  deliveryFeePaisa: number;
  totalPaisa: number;
  courier: string;
  etaDays: number;
  codAvailable: boolean;
}

export interface OrderView {
  id: string;
  number: string;
  state: string;
  paymentMethod: string;
  itemPaisa: number;
  protectionFeePaisa: number;
  deliveryFeePaisa: number;
  totalPaisa: number;
  items: { listingId: string; title: string; pricePaisa: number }[];
  seller: { id: string; handle: string; displayName: string };
  claimWindowHours: number;
  paymentExpiresAt: string | null;
  deliveredAt: string | null;
  releaseAt: string | null;
  dispute: { id: string; status: string } | null;
  timeline: { to: string; event: string; at: string }[];
}

export type CheckoutInstruction =
  | { attemptId: string; type: 'form'; action: string; fields: Record<string, string> }
  | { attemptId: string; type: 'redirect'; url: string };

export interface Category {
  slug: string;
  name: { en: string; ne: string };
  jsonSchema: Record<string, unknown>;
  uiSchema?: Record<string, unknown> | null;
  minVideoSec?: number;
  maxVideoSec?: number;
  codAllowed?: boolean;
  liveCount: number;
  covers: string[];
}

export interface Suggestions {
  recent: string[];
  queries: string[];
  listings: { id: string; title: string; pricePaisa: number; cover: string | null }[];
  shops: { handle: string; displayName: string; avatarUrl: string | null }[];
  categories: string[];
}

export interface TrendingTag {
  tag: string;
  count: number;
}
