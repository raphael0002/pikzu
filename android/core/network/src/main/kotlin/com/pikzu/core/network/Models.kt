package com.pikzu.core.network

import kotlinx.serialization.Serializable
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject

// Wire shapes of the Pikzu API (apps/api; mirrored by apps/web/src/lib/types.ts). Money is integer paisa.

@Serializable
data class SellerSummary(
    val id: String,
    val handle: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val type: String,
    val badge: String,
    val verified: Boolean,
    val isPro: Boolean,
    /** The viewer follows this shop (feed follow button). */
    val following: Boolean = false,
    /** The viewer's own shop: no follow button. */
    val mine: Boolean = false,
)

@Serializable
data class ListingMedia(
    val status: String,
    val r1080: String? = null,
    val r720: String? = null,
    val r480: String? = null,
    /** Data-saver rung (240p); missing on clips processed before it existed. */
    val r240: String? = null,
    /** HEVC 720p (quality track), only on popular clips. */
    val h720: String? = null,
    /** Adaptive HLS master playlist (clips of 20 s or more). */
    val hls: String? = null,
    val poster: String? = null,
    val blurhash: String? = null,
    val durationMs: Long? = null,
)

@Serializable
data class ListingCard(
    val id: String,
    val slug: String,
    val title: String,
    val description: String,
    val categorySlug: String,
    val city: String? = null,
    /** The seller accepts offers ("Make offer" shows only then). */
    val negotiable: Boolean = false,
    val status: String,
    /** Set when the viewer's own unpaid order holds this item: offer "Finish checkout". */
    val pendingOrderId: String? = null,
    val proofCode: String,
    val saveCount: Int,
    /** Plays (replays count, like TikTok/Reels). */
    val views: Int = 0,
    /** Distinct people who played it. */
    val viewers: Int = 0,
    val saved: Boolean,
    val pricePaisa: Long,
    /** While a sale runs: what buyers pay ([pricePaisa] is then the was-price). */
    val salePricePaisa: Long? = null,
    val saleEndsAt: String? = null,
    /** A Deal: a sale ending within 3 days (featured with a countdown). */
    val onDeal: Boolean = false,
    /** Public promo codes for this item. */
    val offers: List<Offer> = emptyList(),
    /** Served as a paid ad in the feed: show a Sponsored label. */
    val sponsored: Boolean = false,
    /** The seller's own deal settings (only on their own listings). */
    val deal: ListingDeal? = null,
    val protectionFeePaisa: Long,
    val deliveryFromPaisa: Long,
    val totalFromPaisa: Long,
    val distanceKm: Double? = null,
    val seller: SellerSummary,
    val media: ListingMedia? = null,
    /** Category-schema answers (size, condition, …); shown as spec tiles on the detail page. */
    val specs: Map<String, JsonElement> = emptyMap(),
    /** Approximate pickup area (~1 km); the exact point is never sent to buyers. */
    val area: GeoArea? = null,
    /** Product photos (Cloudinary); [cover] is the first photo or the clip poster. */
    val images: List<String> = emptyList(),
    val cover: String? = null,
    /** Hashtags from the title/description (lowercase, no '#'). */
    val hashtags: List<String> = emptyList(),
) {
    /** What buyers pay right now: the sale price while a sale runs. */
    val nowPaisa: Long get() = salePricePaisa ?: pricePaisa
}

@Serializable
data class GeoArea(val lat: Double, val lng: Double)

@Serializable
data class SearchPage(
    val items: List<ListingCard>,
    val total: Int,
    /** True when nothing matched the inferred filters and these are the closest matches instead. */
    val relaxed: Boolean = false,
)

@Serializable
data class SuggestListing(val id: String, val title: String, val pricePaisa: Long, val cover: String? = null)

@Serializable
data class SuggestShop(val handle: String, val displayName: String, val avatarUrl: String? = null)

@Serializable
data class TrendingTag(val tag: String, val count: Int)

/** A shop in search results. */
@Serializable
data class ShopHit(
    val handle: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val city: String? = null,
    val verified: Boolean = false,
    val followers: Int = 0,
    val liveListings: Int = 0,
    val following: Boolean = false,
)

/** Unified search: shops, videos and hashtags for one query and tab. */
@Serializable
data class UnifiedResults(
    val tab: String = "top",
    val shops: List<ShopHit> = emptyList(),
    val videos: List<ListingCard> = emptyList(),
    val hashtags: List<TrendingTag> = emptyList(),
    val total: Int = 0,
)

/** Edit a listing: only non-null fields are sent (the JSON config drops nulls). */
@Serializable
data class ListingPatch(
    val title: String? = null,
    val description: String? = null,
    val pricePaisa: Long? = null,
    val specs: Map<String, JsonElement>? = null,
    val images: List<String>? = null,
    /** Replaces the free hashtags. */
    val hashtags: List<String>? = null,
    /** Sale fields: JsonNull clears (plain nulls are dropped). */
    val salePricePaisa: JsonElement? = null,
    val saleEndsAt: JsonElement? = null,
    val negotiable: Boolean? = null,
)

/** A listing in the seller's archive: restorable until [purgeAt]. */
@Serializable
data class ArchivedListing(
    val id: String,
    val title: String,
    val pricePaisa: Long,
    val cover: String? = null,
    val archivedAt: String,
    val purgeAt: String,
)

/** Typeahead for a prefix: popular past queries, matching listings, shops and the likely category. */
@Serializable
data class Suggestions(
    val queries: List<String> = emptyList(),
    val listings: List<SuggestListing> = emptyList(),
    val shops: List<SuggestShop> = emptyList(),
    val categories: List<String> = emptyList(),
)

/** Search filters (all optional); price bounds are whole rupees (converted to paisa on the wire). */
data class SearchFilters(
    val category: String? = null,
    val size: String? = null,
    val condition: String? = null,
    val minPrice: Int? = null,
    val maxPrice: Int? = null,
    val city: String? = null,
    val sort: String = "relevance",
) {
    /** Refinements beyond the category (which is a scope, not a filter). A price range counts once. */
    val active: Int get() =
        listOfNotNull(size, condition, city).size + (if (minPrice != null || maxPrice != null) 1 else 0) + if (sort != "relevance") 1 else 0
}

@Serializable
data class Shop(
    val id: String,
    val handle: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val bio: String? = null,
    val type: String,
    val city: String? = null,
    val badge: String,
    val verified: Boolean,
    val isPro: Boolean,
    val completedOrders: Int,
    val followers: Int,
    /** Plays across the shop's listings. */
    val views: Int = 0,
    /** Distinct people who played any of them. */
    val viewers: Int = 0,
    val following: Boolean,
    val listings: List<ListingCard>,
)

@Serializable
data class AppNotification(
    val id: String,
    val type: String,
    val title: String,
    val body: String,
    val data: Map<String, String> = emptyMap(),
    val readAt: String? = null,
    val createdAt: String,
)

@Serializable
data class FeedPage(val items: List<ListingCard>, val nextCursor: String? = null)

@Serializable
data class BookInfo(val isbn: String, val title: String? = null, val author: String? = null, val year: String? = null)

/** Help desk ticket (messages only in the detail view; staff notes are never sent). */
@Serializable
data class SupportTicket(
    val id: String,
    val number: Int,
    val subject: String,
    val category: String,
    val status: String,
    val lastMessageAt: String,
    val messages: List<TicketMessage> = emptyList(),
)

@Serializable
data class TicketMessage(
    val id: String,
    val fromStaff: Boolean,
    val body: String,
    val createdAt: String,
    val attachments: List<String> = emptyList(),
)

/** Shop setup: whether the typed handle is free, and free suggestions from the shop name. */
@Serializable
data class HandleSuggestions(val available: Boolean? = null, val suggestions: List<String> = emptyList())

/** Items inside the visible map area ([total] counts all of them; [items] is the nearest page). */
@Serializable
data class MapPage(val items: List<ListingCard>, val total: Int = 0)

@Serializable
data class BuyerStanding(val codEligible: Boolean, val trustScore: Int, val completedOrders: Int)

@Serializable
data class MySeller(
    val id: String,
    val handle: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val type: String,
    val kycStatus: String,
    val isPro: Boolean,
)

@Serializable
data class Me(
    val id: String,
    val email: String,
    val name: String,
    val image: String? = null,
    val emailVerified: Boolean,
    val roles: List<String>,
    val buyer: BuyerStanding,
    val seller: MySeller? = null,
    /** False for Google-only accounts (no password to change or confirm with). */
    val hasPassword: Boolean = true,
    /** Set while a requested deletion is pending: when it becomes final. */
    val deletionScheduledFor: String? = null,
)

@Serializable
data class Address(
    val id: String,
    val label: String,
    val recipientName: String,
    val phone: String,
    val province: Int,
    val district: String,
    val municipality: String,
    val ward: Int,
    val tole: String,
    val landmark: String = "",
    val isDefault: Boolean = false,
)

@Serializable
data class NewAddress(
    val label: String,
    val recipientName: String,
    val phone: String,
    val province: Int,
    val district: String,
    val municipality: String,
    val ward: Int,
    val tole: String,
    val landmark: String = "",
    val isDefault: Boolean = true,
)

@Serializable
data class Quote(
    val itemPaisa: Long,
    val protectionFeePaisa: Long,
    val deliveryFeePaisa: Long,
    val totalPaisa: Long,
    val courier: String,
    val etaDays: Int,
    val codAvailable: Boolean,
    /** Platform-funded promo taken off the total (shop promos are already in itemPaisa). */
    val discountPaisa: Long = 0,
    val promo: AppliedPromo? = null,
)

@Serializable
data class OrderItem(val listingId: String, val title: String, val pricePaisa: Long)

@Serializable
data class OrderSeller(val id: String, val handle: String, val displayName: String)

@Serializable
data class TimelineEntry(val to: String, val event: String, val at: String)

@Serializable
data class DisputeRef(val id: String, val status: String)

@Serializable
data class OrderView(
    val id: String,
    val number: String,
    /** "buyer" or "seller": which actions this viewer gets. */
    val viewer: String = "buyer",
    val state: String,
    val paymentMethod: String,
    val itemPaisa: Long,
    val protectionFeePaisa: Long,
    val deliveryFeePaisa: Long,
    val totalPaisa: Long,
    val items: List<OrderItem>,
    val seller: OrderSeller,
    val claimWindowHours: Int,
    val paymentExpiresAt: String? = null,
    val deliveredAt: String? = null,
    val releaseAt: String? = null,
    val dispute: DisputeRef? = null,
    val timeline: List<TimelineEntry> = emptyList(),
)

/** A row in GET /orders (Buying or Selling): enough for the list; open the order for the rest. */
@Serializable
data class OrderSummary(
    val id: String,
    val number: String,
    val state: String,
    val paymentMethod: String,
    val totalPaisa: Long,
    val itemPaisa: Long = 0,
    val itemCount: Int = 1,
    val title: String,
    val counterpart: String? = null,
    val poster: String? = null,
    val releaseAt: String? = null,
    val createdAt: String,
)

/** Wallet hand-off. Apps open [launchUrl] in a Custom Tab; the API signs it and returns to pikzu://payment. */
@Serializable
data class CheckoutInstruction(val attemptId: String, val type: String, val launchUrl: String)

@Serializable
data class LocalizedText(val en: String, val ne: String)

@Serializable
data class Category(
    val slug: String,
    val version: Int,
    val name: LocalizedText,
    val jsonSchema: JsonObject,
    val uiSchema: JsonObject,
    val videoPrompts: List<LocalizedText>,
    val minVideoSec: Int,
    val maxVideoSec: Int,
    val requiresImei: Boolean = false,
    /** Active items in the category (Explore tiles). */
    val liveCount: Int = 0,
    /** Up to three recent cover pictures (Explore tiles). */
    val covers: List<String> = emptyList(),
)

@Serializable
data class UploadSession(
    val assetId: String,
    val proofCode: String,
    val uploadUrl: String,
    val headers: Map<String, String>,
    val expiresAt: String,
)

@Serializable
data class KycStatusResponse(val status: String, val submittedAt: String? = null, val note: String? = null)

@Serializable
data class KycUpload(val key: String, val uploadUrl: String, val headers: Map<String, String> = emptyMap())

@Serializable
data class UploadTarget(val uploadUrl: String, val headers: Map<String, String>, val expiresAt: String)

@Serializable
data class MediaStatus(
    val id: String,
    val kind: String,
    val status: String,
    val proofCode: String,
    val rejectReason: String? = null,
)

@Serializable
data class NewListing(
    val categorySlug: String,
    val title: String,
    val description: String,
    val pricePaisa: Long,
    val specs: Map<String, JsonElement>,
    /** Proof video; null for a photo-only listing. */
    val mediaAssetId: String? = null,
    val city: String,
    /** Consignment ("Sell for me"): the owner the shop sells for, and the owner's share in basis points. */
    val consignorId: String? = null,
    val consignorShareBps: Int? = null,
    /** Pickup point; buyers only ever see it rounded to ~1 km. */
    val location: GeoArea? = null,
    /** Free hashtags, without the #. */
    val hashtags: List<String> = emptyList(),
    val negotiable: Boolean = false,
    val salePricePaisa: Long? = null,
    val saleEndsAt: String? = null,
    /** Cloudinary photo URLs from [PikzuApi.uploadPhoto]; the first becomes the cover. */
    val images: List<String> = emptyList(),
)

/** Someone a shop sells for; the phone arrives masked. */
@Serializable
data class Consignor(val id: String, val name: String, val phoneMasked: String? = null, val defaultShareBps: Int)

@Serializable
data class NewSeller(val handle: String, val displayName: String, val type: String, val city: String)

/** GET /sellers/me: the seller's own limits and standing. */
@Serializable
data class SellerProfile(
    val handle: String,
    val displayName: String,
    val avatarUrl: String? = null,
    val kycStatus: String,
    val listingLimit: Int,
    val payoutHoldDays: Int,
    val isPro: Boolean,
    val badge: String,
    /** "individual" or "shop"; consignment is for shops. */
    val type: String = "individual",
    /** Buyers can pick cash on delivery (Check-then-pay) on this shop's items. */
    val acceptsCod: Boolean = true,
)

/** Where payouts go; the account number arrives masked. */
@Serializable
data class PayoutMethod(val method: String, val accountName: String, val accountNumberMasked: String, val bankName: String? = null)

@Serializable
data class NewPayoutMethod(val method: String, val accountName: String, val accountNumber: String, val bankName: String? = null)

@Serializable
data class Created(val id: String)

@Serializable
data class ListingRef(val id: String, val title: String, val pricePaisa: Long? = null, val status: String? = null, val poster: String? = null)

@Serializable
data class Counterpart(val name: String, val handle: String? = null)

@Serializable
data class LastMessage(
    val body: String,
    val attachments: List<String> = emptyList(),
    val createdAt: String,
    val id: String? = null,
    val kind: String = "text",
    val senderUserId: String? = null,
)

@Serializable
data class ConversationSummary(
    val id: String,
    val role: String,
    val listing: ListingRef,
    val counterpart: Counterpart,
    val lastMessage: LastMessage? = null,
    val lastMessageAt: String? = null,
    val archived: Boolean = false,
    val muted: Boolean = false,
    val counterpartUserId: String? = null,
    val unreadCount: Int = 0,
    /** What the other side has read / received: drives ticks on my messages. */
    val counterpartReadAt: String? = null,
    val counterpartDeliveredAt: String? = null,
)

@Serializable
data class Message(
    val id: String,
    val senderUserId: String,
    val kind: String,
    val body: String,
    val wasMasked: Boolean = false,
    /** Photos (receipts, proof) in this message. */
    val attachments: List<String> = emptyList(),
    val offerId: String? = null,
    /** Sender-made id: a retried send never duplicates, and pending bubbles swap for the stored one. */
    val clientId: String? = null,
    val createdAt: String,
)

@Serializable
data class MessagePage(
    val items: List<Message>,
    val nextBefore: String? = null,
    val counterpartReadAt: String? = null,
    val counterpartDeliveredAt: String? = null,
)

@Serializable
data class UnreadCount(val count: Int)

/** Live chat event from GET /conversations/stream (SSE): message, offer, read, delivered or ping. */
@Serializable
data class ChatEvent(
    val type: String,
    val conversationId: String? = null,
    val payload: kotlinx.serialization.json.JsonElement? = null,
)

@Serializable
internal data class Problem(val title: String? = null, val detail: String? = null, val code: String? = null, val message: String? = null)

/** Server-signed parameters for one direct upload to Cloudinary. */
@Serializable
data class SignedImageUpload(
    val cloudName: String,
    val apiKey: String,
    val timestamp: Long,
    val folder: String,
    val signature: String,
    val uploadUrl: String,
    /** Signed by the API: Cloudinary refuses other formats and caps the stored size. */
    val allowedFormats: String? = null,
    val transformation: String? = null,
)

@Serializable
internal data class CloudinaryUploaded(@kotlinx.serialization.SerialName("secure_url") val secureUrl: String)

/** A seller's sale settings on their own listing. */
@Serializable
data class ListingDeal(
    val salePricePaisa: Long? = null,
    val saleEndsAt: String? = null,
)

/** The promo applied to a quote: who pays for it and how much it takes off. */
@Serializable
data class AppliedPromo(val code: String, val fundedBy: String, val discountPaisa: Long)

/** A shop's promo code (what buyers type at checkout). */
@Serializable
data class PromoCode(
    val id: String,
    val code: String,
    val listingId: String? = null,
    /** percent | amount */
    val kind: String,
    val value: Long,
    val minOrderPaisa: Long = 0,
    val firstOrderOnly: Boolean = false,
    val endsAt: String? = null,
    val maxUses: Int? = null,
    val uses: Int = 0,
    val active: Boolean = true,
    val discountGivenPaisa: Long = 0,
    val public: Boolean = false,
)

/** Seller money and shop numbers for the Seller hub. */
@Serializable
data class SellerEarnings(
    /** Buyers paid; released to you after delivery and the claim window. */
    val heldPaisa: Long,
    /** Released; goes out in the next payout. */
    val availablePaisa: Long,
    val paidOutPaisa: Long,
    val payouts: List<PayoutRecord> = emptyList(),
    val stats: SellerStats,
    /** Last 14 days, oldest first. */
    val series: List<DayStat> = emptyList(),
)

@Serializable
data class DayStat(val day: String, val views: Long = 0, val orders: Long = 0, val salesPaisa: Long = 0)

/** A public promo code that applies to an item. */
@Serializable
data class Offer(val code: String, val label: String, val byPikzu: Boolean = false)

@Serializable
data class PayoutRecord(
    val id: String,
    val amountPaisa: Long,
    val method: String,
    /** pending / paid / failed */
    val status: String,
    val batchDate: String,
    val paidAt: String? = null,
)

@Serializable
data class SellerStats(
    val views: Int = 0,
    val saves: Int = 0,
    val liveListings: Int = 0,
    val ordersToShip: Int = 0,
    val completedOrders: Int = 0,
)

/** Admin announcement shown as a floating card (notice, promo, deal, celebration, update). */
@Serializable
data class Announcement(
    val id: String,
    val kind: String = "notice",
    val title: String? = null,
    val body: String? = null,
    val imageUrl: String? = null,
    val ctaLabel: String? = null,
    val linkUrl: String? = null,
    val theme: String = "accent",
    val autoCloseSeconds: Int = 10,
    val frequency: String = "once",
    val dismissible: Boolean = true,
    val updatedAt: String,
)

/** A sponsor / promo banner. [linkUrl]: "#tag", "category:<slug>", "@handle" or an https link. */
@Serializable
data class Banner(
    val id: String,
    val title: String,
    val imageUrl: String,
    val linkUrl: String,
    val sponsor: String? = null,
)

@Serializable
data class Interests(val categories: List<String> = emptyList())

/** A resumable (multipart) upload: parts already stored are skipped on resume. uploadId null = use one PUT. */
@Serializable
data class ResumableUpload(val uploadId: String? = null, val partSize: Long, val parts: List<StoredPart> = emptyList())

@Serializable
data class StoredPart(val partNumber: Int, val sizeBytes: Long = 0)

@Serializable
data class PartUrl(val partNumber: Int, val url: String)

@Serializable
data class PartUrls(val urls: List<PartUrl>)

/** One of the seller's ads (a paid boost). */
@Serializable
data class MyBoost(
    val id: String,
    val listing: ListingRef2,
    /** pending_review, active, expired, rejected */
    val status: String,
    val spendPaisa: Long,
    val hours: Int,
    val impressions: Int = 0,
    val endsAt: String? = null,
    /** Share of the run elapsed, 0-1. */
    val progress: Float = 0f,
    val reviewNote: String? = null,
)

@Serializable
data class ListingRef2(val id: String, val title: String)

