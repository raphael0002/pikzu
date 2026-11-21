package com.pikzu.core.network

import io.ktor.http.HttpHeaders
import io.ktor.http.Headers
import io.ktor.client.request.forms.formData
import io.ktor.client.request.forms.submitFormWithBinaryData
import android.content.Context
import androidx.datastore.core.DataStore
import androidx.datastore.preferences.core.Preferences
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import io.ktor.client.HttpClient
import kotlinx.coroutines.flow.flow
import io.ktor.utils.io.readUTF8Line
import io.ktor.client.statement.bodyAsChannel
import io.ktor.client.request.accept
import io.ktor.client.request.prepareGet
import io.ktor.client.plugins.timeout
import io.ktor.client.plugins.HttpTimeoutConfig
import io.ktor.client.plugins.HttpTimeout
import io.ktor.client.call.body
import io.ktor.client.engine.HttpClientEngine
import io.ktor.client.engine.okhttp.OkHttp
import io.ktor.client.plugins.contentnegotiation.ContentNegotiation
import io.ktor.client.request.HttpRequestBuilder
import io.ktor.client.request.bearerAuth
import io.ktor.client.request.header
import io.ktor.client.request.parameter
import io.ktor.client.request.put
import io.ktor.client.request.request
import io.ktor.client.request.setBody
import io.ktor.client.statement.HttpResponse
import io.ktor.client.statement.bodyAsText
import io.ktor.http.ContentType
import io.ktor.http.HttpMethod
import io.ktor.http.content.OutgoingContent
import io.ktor.util.cio.readChannel
import io.ktor.http.contentType
import io.ktor.http.isSuccess
import io.ktor.serialization.kotlinx.json.json
import java.io.File
import java.util.UUID
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.flow.map
import kotlinx.serialization.json.Json
import kotlinx.serialization.json.JsonArray
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.encodeToJsonElement

/** API failure carrying the server's problem `code` (e.g. EMAIL_NOT_VERIFIED) and a user-facing message. */
class ApiException(val status: Int, val code: String?, override val message: String) : Exception(message)

private val Context.sessionStore by preferencesDataStore("session")
private val TOKEN = stringPreferencesKey("bearer")

/**
 * Better Auth bearer session in app-private DataStore (excluded from backups by the app manifest).
 * The token is only ever sent to [BuildConfig.API_URL].
 */
class Session(private val store: DataStore<Preferences>) {
    constructor(context: Context) : this(context.applicationContext.sessionStore)

    val token: Flow<String?> = store.data.map { it[TOKEN] }

    suspend fun current(): String? = token.first()

    suspend fun save(value: String) {
        store.edit { it[TOKEN] = value }
    }

    suspend fun clear() {
        store.edit { it.remove(TOKEN) }
    }
}

/**
 * Media and upload URLs from a dev API point at its own localhost, which a phone or emulator cannot
 * reach; send those through the configured API origin instead. Real hosts pass through untouched.
 */
fun resolveMediaUrl(url: String, apiUrl: String = BuildConfig.API_URL): String {
    val match = Regex("""^https?://(localhost|127\.0\.0\.1)(:\d+)?(?=[/?#]|$)""").find(url) ?: return url
    return apiUrl.trimEnd('/') + url.substring(match.range.last + 1)
}

val PikzuJson = Json {
    ignoreUnknownKeys = true
    explicitNulls = false
    encodeDefaults = true
}

/** JSON object body from plain values: strings, numbers, booleans, lists of those, or nested JSON. */
fun jsonOf(vararg pairs: Pair<String, Any?>): JsonObject = JsonObject(pairs.associate { (k, v) -> k to toJson(v) })

private fun toJson(value: Any?): JsonElement = when (value) {
    null -> JsonNull
    is JsonElement -> value
    is String -> JsonPrimitive(value)
    is Number -> JsonPrimitive(value)
    is Boolean -> JsonPrimitive(value)
    is List<*> -> JsonArray(value.map(::toJson))
    else -> error("Unsupported JSON value: ${value::class.simpleName}")
}

class PikzuApi(
    private val session: Session,
    engine: HttpClientEngine = OkHttp.create(),
    private val baseUrl: String = BuildConfig.API_URL,
) {
    private val http = HttpClient(engine) {
        expectSuccess = false
        install(ContentNegotiation) { json(PikzuJson) }
        // Only the live chat stream sets a timeout (infinite); everything else keeps engine defaults.
        install(HttpTimeout)
    }

    /** Sends a request with the bearer session; maps RFC 7807 problems to [ApiException]. */
    private suspend fun call(
        method: HttpMethod,
        path: String,
        body: JsonElement? = null,
        configure: HttpRequestBuilder.() -> Unit = {},
    ): HttpResponse {
        val token = session.current()
        val response = http.request("$baseUrl/v1/$path") {
            this.method = method
            if (token != null) bearerAuth(token)
            if (body != null || method == HttpMethod.Post) {
                contentType(ContentType.Application.Json)
                setBody(body ?: JsonObject(emptyMap()))
            }
            configure()
        }
        if (response.status.isSuccess()) return response
        // A revoked or expired session: forget it so the app shows sign-in.
        if (response.status.value == 401 && token != null) session.clear()
        val problem = runCatching { PikzuJson.decodeFromString<Problem>(response.bodyAsText()) }.getOrNull()
        throw ApiException(
            response.status.value,
            problem?.code,
            problem?.detail ?: problem?.message ?: problem?.title ?: "Something went wrong. Please try again.",
        )
    }

    private inline fun <reified T> encode(value: T): JsonElement = PikzuJson.encodeToJsonElement(value)

    // ---- auth (Better Auth + bearer plugin) ---------------------------------------------------
    private suspend fun keepSession(response: HttpResponse) {
        val token = response.headers["set-auth-token"] ?: throw ApiException(500, null, "Sign-in did not return a session")
        session.save(token)
    }

    suspend fun signInEmail(email: String, password: String) =
        keepSession(call(HttpMethod.Post, "auth/sign-in/email", jsonOf("email" to email, "password" to password)))

    /** Creates the account; a 6-digit code is emailed to verify it (see [verifyEmailOtp]). */
    suspend fun signUpEmail(name: String, email: String, password: String) {
        call(HttpMethod.Post, "auth/sign-up/email", jsonOf("name" to name, "email" to email, "password" to password))
    }

    /** Confirms the email with the 6-digit code; signs in (the API returns a session). */
    suspend fun verifyEmailOtp(email: String, otp: String) =
        keepSession(call(HttpMethod.Post, "auth/email-otp/verify-email", jsonOf("email" to email, "otp" to otp)))

    /** Sends a new email-verification code. */
    suspend fun sendVerificationOtp(email: String) {
        call(HttpMethod.Post, "auth/email-otp/send-verification-otp", jsonOf("email" to email, "type" to "email-verification"))
    }

    /** Emails a password-reset code (always succeeds, so it never reveals whether the email exists). */
    suspend fun requestPasswordResetOtp(email: String) {
        call(HttpMethod.Post, "auth/email-otp/request-password-reset", jsonOf("email" to email))
    }

    /** Sets a new password with the emailed code; every device is signed out. */
    suspend fun resetPasswordOtp(email: String, otp: String, password: String) {
        call(HttpMethod.Post, "auth/email-otp/reset-password", jsonOf("email" to email, "otp" to otp, "password" to password))
    }

    /** Signed in: change the password; other devices are signed out, this one keeps a fresh session. */
    suspend fun changePassword(current: String, new: String) {
        val response = call(
            HttpMethod.Post,
            "auth/change-password",
            jsonOf("currentPassword" to current, "newPassword" to new, "revokeOtherSessions" to true),
        )
        response.headers["set-auth-token"]?.let { session.save(it) }
    }

    /** Signs out every other device; returns how many were signed in (counted just before). */
    suspend fun revokeOtherSessions(): Int {
        val before = runCatching {
            PikzuJson.decodeFromString<kotlinx.serialization.json.JsonArray>(call(HttpMethod.Get, "auth/list-sessions").bodyAsText()).size
        }.getOrDefault(1)
        call(HttpMethod.Post, "auth/revoke-other-sessions", jsonOf())
        return (before - 1).coerceAtLeast(0)
    }

    /** Google ID token from Credential Manager; its audience is the web OAuth client. */
    suspend fun signInGoogle(idToken: String) = keepSession(
        call(HttpMethod.Post, "auth/sign-in/social", jsonOf("provider" to "google", "idToken" to jsonOf("token" to idToken))),
    )

    suspend fun signOut() {
        runCatching { call(HttpMethod.Post, "auth/sign-out") }
        session.clear()
    }

    suspend fun me(): Me = call(HttpMethod.Get, "me").body()

    /** Asks to delete the account (30-day grace); every session ends, this one included. */
    suspend fun deleteAccount(password: String?, confirm: String) {
        call(HttpMethod.Post, "me/delete", jsonOf("password" to password?.takeIf(String::isNotEmpty), "confirm" to confirm))
        session.clear()
    }

    suspend fun reactivateAccount() {
        call(HttpMethod.Post, "me/reactivate", jsonOf())
    }

    suspend fun registerPushToken(token: String) {
        call(HttpMethod.Post, "push-tokens", jsonOf("token" to token, "platform" to "android"))
    }

    // ---- catalog ----------------------------------------------------------------------------
    suspend fun feed(tab: String, cursor: String?, lat: Double? = null, lng: Double? = null, limit: Int = 10): FeedPage = call(HttpMethod.Get, "feed") {
        parameter("tab", tab)
        parameter("limit", limit)
        if (cursor != null) parameter("cursor", cursor)
        if (lat != null && lng != null) {
            parameter("lat", lat)
            parameter("lng", lng)
        }
    }.body()

    suspend fun listing(id: String): ListingCard = call(HttpMethod.Get, "listings/$id").body()

    /** A listing from its share link (`/@handle/slug`). */
    suspend fun listingBySlug(handle: String, slug: String): ListingCard = call(HttpMethod.Get, "shops/$handle/listings/$slug").body()

    suspend fun savedListings(): List<ListingCard> = call(HttpMethod.Get, "listings/saved").body()

    /** Search by photo: [jpeg] is a small JPEG (the app resizes it first). */
    /** Map screen: live items in the visible box, with search, category, price (rupees) and sort. */
    suspend fun mapItems(
        south: Double,
        west: Double,
        north: Double,
        east: Double,
        query: String? = null,
        category: String? = null,
        minPrice: Int? = null,
        maxPrice: Int? = null,
        sort: String = "nearest",
    ): MapPage = call(HttpMethod.Get, "map") {
        parameter("minLat", south.coerceIn(26.0, 31.0))
        parameter("minLng", west.coerceIn(79.5, 89.0))
        parameter("maxLat", north.coerceIn(26.0, 31.0))
        parameter("maxLng", east.coerceIn(79.5, 89.0))
        query?.takeIf(String::isNotBlank)?.let { parameter("q", it.trim().take(80)) }
        category?.let { parameter("category", it) }
        minPrice?.let { parameter("minPrice", it) }
        maxPrice?.let { parameter("maxPrice", it) }
        parameter("sort", sort)
    }.body()

    /** One search box: tab is top, shops, videos or hashtags. */
    suspend fun searchAll(query: String, tab: String, limit: Int = 20, offset: Int = 0): UnifiedResults = call(HttpMethod.Get, "search/all") {
        parameter("q", query.take(80))
        parameter("tab", tab)
        parameter("limit", limit)
        if (offset > 0) parameter("offset", offset)
    }.body()

    suspend fun searchByPhoto(jpeg: ByteArray): FeedPage = call(
        HttpMethod.Post,
        "search/photo",
        jsonOf("image" to java.util.Base64.getEncoder().encodeToString(jpeg)),
    ).body()

    /** Visually similar items ("More like this"). */
    suspend fun similar(listingId: String): FeedPage = call(HttpMethod.Get, "listings/$listingId/similar").body()

    suspend fun search(query: String, filters: SearchFilters = SearchFilters(), limit: Int = 30, offset: Int = 0): SearchPage = call(HttpMethod.Get, "search") {
        parameter("q", query)
        parameter("limit", limit)
        if (offset > 0) parameter("offset", offset)
        filters.city?.let { parameter("city", it) }
        parameter("sort", filters.sort)
        filters.category?.let { parameter("category", it) }
        filters.size?.let { parameter("size", it) }
        filters.condition?.let { parameter("condition", it) }
        // UI works in rupees; the API (like all money) takes paisa.
        filters.minPrice?.let { parameter("minPrice", it * 100L) }
        filters.maxPrice?.let { parameter("maxPrice", it * 100L) }
    }.body()

    suspend fun suggest(prefix: String): Suggestions = call(HttpMethod.Get, "search/suggest") { parameter("q", prefix) }.body()

    /** Hides this item, its seller or its category ([reason]: item|seller|category) from For You for 7 days. */
    suspend fun notInterested(listingId: String, reason: String) {
        call(HttpMethod.Post, "feed/not-interested", jsonOf("listingId" to listingId, "reason" to reason))
    }

    suspend fun trendingHashtags(limit: Int = 12): List<TrendingTag> =
        call(HttpMethod.Get, "hashtags/trending") { parameter("limit", limit) }.body()

    /** Existing tags starting with [q], with how many live listings use each (trending when blank). */
    suspend fun searchHashtags(q: String): List<TrendingTag> =
        call(HttpMethod.Get, "hashtags/search") { parameter("q", q) }.body()

    /** Hashtags to offer while listing (brand, product name, category, trending). */
    suspend fun suggestHashtags(title: String, category: String?): List<String> = call(HttpMethod.Get, "hashtags/suggest") {
        parameter("title", title)
        category?.let { parameter("category", it) }
    }.body()

    suspend fun shop(handle: String): Shop = call(HttpMethod.Get, "shops/$handle").body()

    suspend fun setFollowing(handle: String, follow: Boolean) {
        call(if (follow) HttpMethod.Post else HttpMethod.Delete, "shops/$handle/follow")
    }

    suspend fun notifications(): List<AppNotification> = call(HttpMethod.Get, "notifications").body()

    suspend fun markAllNotificationsRead() {
        call(HttpMethod.Post, "notifications/read", jsonOf("ids" to "all"))
    }

    suspend fun setSaved(listingId: String, saved: Boolean) {
        call(if (saved) HttpMethod.Post else HttpMethod.Delete, "listings/$listingId/save")
    }

    /** Watch-time signal for ranking; best effort, never surfaces errors. */
    suspend fun recordView(listingId: String, watchedMs: Long, completed: Boolean) {
        runCatching {
            call(
                HttpMethod.Post,
                "listings/$listingId/views",
                jsonOf("watchedMs" to watchedMs.coerceIn(0, 600_000), "completed" to completed),
            )
        }
    }

    suspend fun categories(): List<Category> = call(HttpMethod.Get, "categories").body()

    // ---- help desk ----------------------------------------------------------------------------
    suspend fun supportTickets(): List<SupportTicket> = call(HttpMethod.Get, "support/tickets").body()

    suspend fun supportTicket(id: String): SupportTicket = call(HttpMethod.Get, "support/tickets/$id").body()

    suspend fun openSupportTicket(category: String, subject: String, body: String, attachments: List<String> = emptyList()): SupportTicket =
        call(
            HttpMethod.Post,
            "support/tickets",
            jsonOf("category" to category, "subject" to subject, "body" to body, "attachments" to attachments),
        ).body()

    suspend fun replySupportTicket(id: String, body: String, attachments: List<String> = emptyList()): SupportTicket =
        call(HttpMethod.Post, "support/tickets/$id/messages", jsonOf("body" to body, "attachments" to attachments)).body()

    /** Handle ideas from the shop name, and whether [handle] is free. */
    suspend fun handleSuggestions(name: String, city: String?, handle: String?): HandleSuggestions = call(HttpMethod.Get, "sellers/handles") {
        parameter("name", name.take(60))
        city?.takeIf(String::isNotBlank)?.let { parameter("city", it.take(40)) }
        handle?.takeIf(String::isNotBlank)?.let { parameter("handle", it.take(24)) }
    }.body()

    /** Title, author and year for a scanned ISBN (nulls when unknown). */
    suspend fun bookByIsbn(isbn: String): BookInfo = call(HttpMethod.Get, "books/isbn/${isbn.filter { it.isDigit() || it == 'X' || it == 'x' }.take(13)}").body()

    /** Cold start: categories a new viewer picked; seeds their first feed. */
    suspend fun interests(): Interests = call(HttpMethod.Get, "me/interests").body()

    suspend fun setInterests(categories: List<String>) {
        call(HttpMethod.Put, "me/interests", jsonOf("categories" to categories))
    }

    suspend fun becomeSeller(seller: NewSeller): MySeller = call(HttpMethod.Post, "sellers", encode(seller)).body()

    suspend fun createListing(listing: NewListing): Created = call(HttpMethod.Post, "listings", encode(listing)).body()

    suspend fun updateListing(id: String, patch: ListingPatch): ListingCard = call(HttpMethod.Patch, "listings/$id", encode(patch)).body()

    /** Moves the listing to the seller's archive (restorable for 30 days). */
    suspend fun archiveListing(id: String) {
        call(HttpMethod.Delete, "listings/$id")
    }

    suspend fun archivedListings(): List<ArchivedListing> = call(HttpMethod.Get, "listings/archived").body()

    suspend fun restoreListing(id: String): ListingCard = call(HttpMethod.Post, "listings/$id/restore").body()

    /** Shops only (the API answers 403 SHOPS_ONLY for individuals). */
    suspend fun consignors(): List<Consignor> = call(HttpMethod.Get, "consignors").body()

    suspend fun addConsignor(name: String, phone: String?, shareBps: Int): Consignor =
        call(
            HttpMethod.Post,
            "consignors",
            jsonOf(*listOfNotNull("name" to name, phone?.let { "phone" to it }, "defaultShareBps" to shareBps).toTypedArray()),
        ).body()

    // ---- seller hub -------------------------------------------------------------------------
    suspend fun sellerProfile(): SellerProfile = call(HttpMethod.Get, "sellers/me").body()

    /** Shop logo; null removes it. */
    /** Turns cash on delivery on or off for this seller's orders. */
    suspend fun setAcceptsCod(on: Boolean) {
        call(HttpMethod.Patch, "sellers/me", jsonOf("acceptsCod" to on))
    }

    suspend fun setShopAvatar(url: String?) {
        call(HttpMethod.Patch, "sellers/me", jsonOf("avatarUrl" to url))
    }

    /** Display name shown to sellers and on reviews. */
    suspend fun setName(name: String) {
        call(HttpMethod.Patch, "me", jsonOf("name" to name))
    }

    /** Profile photo; null removes it. */
    suspend fun setProfilePhoto(url: String?) {
        call(HttpMethod.Patch, "me", jsonOf("image" to url))
    }

    suspend fun signImage(purpose: String): SignedImageUpload =
        call(HttpMethod.Post, "media/images/sign", jsonOf("purpose" to purpose)).body()

    /**
     * Uploads one photo straight to Cloudinary with a server signature (purpose: listing, avatar or
     * shop) and returns its URL. The image never passes through Pikzu's servers.
     */
    suspend fun uploadPhoto(bytes: ByteArray, purpose: String): String {
        val signed = signImage(purpose)
        val response = http.submitFormWithBinaryData(
            url = signed.uploadUrl,
            formData = formData {
                append("api_key", signed.apiKey)
                append("timestamp", signed.timestamp.toString())
                append("folder", signed.folder)
                append("signature", signed.signature)
                signed.allowedFormats?.let { append("allowed_formats", it) }
                signed.transformation?.let { append("transformation", it) }
                append("file", bytes, Headers.build {
                    append(HttpHeaders.ContentType, "image/webp")
                    append(HttpHeaders.ContentDisposition, "filename=\"photo.webp\"")
                })
            },
        )
        if (!response.status.isSuccess()) throw ApiException(response.status.value, "UPLOAD_FAILED", "Photo upload failed. Please try again.")
        return PikzuJson.decodeFromString<CloudinaryUploaded>(response.bodyAsText()).secureUrl
    }

    suspend fun myListings(): List<ListingCard> = call(HttpMethod.Get, "listings/mine").body()

    /** JSON `null` until the seller adds one. */
    suspend fun payoutMethod(): PayoutMethod? =
        PikzuJson.decodeFromString<PayoutMethod?>(call(HttpMethod.Get, "sellers/me/payout-method").bodyAsText())

    suspend fun setPayoutMethod(method: NewPayoutMethod) {
        call(HttpMethod.Put, "sellers/me/payout-method", encode(method))
    }

    /** 24 h "standard" boost, paid by wallet like an order (Custom Tab, pikzu://payment return). */
    suspend fun boost(listingId: String, gateway: String): CheckoutInstruction =
        call(HttpMethod.Post, "boosts", jsonOf("listingId" to listingId, "tier" to "standard", "gateway" to gateway, "returnTo" to "app")).body()

    // ---- media ------------------------------------------------------------------------------
    /** [sha256] (hex) lets the server refuse a clip that is already on Pikzu before uploading it. */
    suspend fun createUpload(kind: String, sha256: String? = null): UploadSession = call(
        HttpMethod.Post,
        "media/uploads",
        jsonOf("kind" to kind, "contentType" to "video/mp4", *listOfNotNull(sha256?.let { "sha256" to it }).toTypedArray()),
    ).body()

    suspend fun startResumable(assetId: String): ResumableUpload =
        call(HttpMethod.Post, "media/uploads/$assetId/multipart").body()

    suspend fun partUrls(assetId: String, partNumbers: List<Int>): PartUrls =
        call(HttpMethod.Post, "media/uploads/$assetId/multipart/parts", jsonOf("partNumbers" to partNumbers)).body()

    suspend fun completeResumable(assetId: String) {
        call(HttpMethod.Post, "media/uploads/$assetId/multipart/complete")
    }

    /** PUT one part (bytes [offset, offset+length) of [file]) to its presigned URL. */
    suspend fun putPart(url: String, file: File, offset: Long, length: Long) {
        val bytes = java.io.RandomAccessFile(file, "r").use { raf ->
            ByteArray(length.toInt()).also {
                raf.seek(offset)
                raf.readFully(it)
            }
        }
        val response = http.put(resolveMediaUrl(url, baseUrl)) { setBody(bytes) }
        if (!response.status.isSuccess()) throw ApiException(response.status.value, "UPLOAD_FAILED", "Upload failed, will retry")
    }

    suspend fun refreshUpload(assetId: String): UploadTarget =
        call(HttpMethod.Post, "media/uploads/$assetId/url", jsonOf("contentType" to "video/mp4")).body()

    suspend fun completeUpload(assetId: String) {
        call(HttpMethod.Post, "media/uploads/$assetId/complete")
    }

    /** Identity verification (KYC): status, then documents uploaded privately and submitted. */
    suspend fun kycStatus(): KycStatusResponse = call(HttpMethod.Get, "kyc").body()

    /** Uploads one ID photo to private storage; returns its key for [submitKyc]. */
    suspend fun uploadKycDocument(bytes: ByteArray, contentType: String = "image/webp"): String {
        val target: KycUpload = call(HttpMethod.Post, "kyc/uploads", jsonOf("contentType" to contentType)).body()
        val response = http.put(resolveMediaUrl(target.uploadUrl, baseUrl)) {
            target.headers.filterKeys { !it.equals("content-type", true) }.forEach { (k, v) -> header(k, v) }
            setBody(io.ktor.http.content.ByteArrayContent(bytes, ContentType.parse(contentType)))
        }
        if (!response.status.isSuccess()) throw ApiException(response.status.value, "UPLOAD_FAILED", "Upload failed. Please try again.")
        return target.key
    }

    suspend fun submitKyc(legalName: String, idType: String, idNumber: String, documentKeys: List<String>) {
        call(HttpMethod.Post, "kyc", jsonOf("legalName" to legalName, "idType" to idType, "idNumber" to idNumber, "documentKeys" to documentKeys))
    }

    suspend fun mediaStatus(assetId: String): MediaStatus = call(HttpMethod.Get, "media/$assetId").body()

    /** PUT the clip to its presigned URL (R2/MinIO, or the API's local driver). No session is sent there. */
    suspend fun putFile(target: UploadTarget, file: File) {
        val type = target.headers.entries.firstOrNull { it.key.equals("content-type", true) }?.value ?: "video/mp4"
        val response = http.put(resolveMediaUrl(target.uploadUrl, baseUrl)) {
            // Ktor owns Content-Type; it comes from the body below.
            target.headers.filterKeys { !it.equals("content-type", true) }.forEach { (k, v) -> header(k, v) }
            // Explicit length: presigned PUTs reject chunked transfer encoding.
            setBody(
                object : OutgoingContent.ReadChannelContent() {
                    override val contentType = ContentType.parse(type)
                    override val contentLength = file.length()
                    override fun readFrom() = file.readChannel()
                },
            )
        }
        if (!response.status.isSuccess()) throw ApiException(response.status.value, "UPLOAD_FAILED", "Upload failed, will retry")
    }

    // ---- orders & checkout ------------------------------------------------------------------
    suspend fun addresses(): List<Address> = call(HttpMethod.Get, "addresses").body()

    suspend fun addAddress(address: NewAddress): Address = call(HttpMethod.Post, "addresses", encode(address)).body()

    suspend fun updateAddress(id: String, address: NewAddress): Address = call(HttpMethod.Patch, "addresses/$id", encode(address)).body()

    suspend fun quote(listingId: String, addressId: String, promoCode: String? = null): Quote =
        call(HttpMethod.Post, "orders/quote", orderJson(listingId, addressId, promoCode)).body()

    private fun orderJson(listingId: String, addressId: String, promoCode: String?, vararg more: Pair<String, Any?>) = jsonOf(
        "listingIds" to listOf(listingId),
        "addressId" to addressId,
        *more,
        *listOfNotNull(promoCode?.let { "promoCode" to it }).toTypedArray(),
    )

    /** The idempotency key makes a retried tap return the same order instead of a second one. */
    suspend fun placeOrder(
        listingId: String,
        addressId: String,
        paymentMethod: String,
        idempotencyKey: String = UUID.randomUUID().toString(),
        promoCode: String? = null,
    ): OrderView = call(
        HttpMethod.Post,
        "orders",
        orderJson(listingId, addressId, promoCode, "paymentMethod" to paymentMethod),
    ) { header("idempotency-key", idempotencyKey) }.body()

    suspend fun pay(orderId: String, gateway: String): CheckoutInstruction =
        call(HttpMethod.Post, "payments/initiate", jsonOf("orderId" to orderId, "gateway" to gateway, "returnTo" to "app")).body()

    suspend fun orders(asSeller: Boolean): List<OrderSummary> =
        call(HttpMethod.Get, "orders") { if (asSeller) parameter("role", "seller") }.body()

    suspend fun order(id: String): OrderView = call(HttpMethod.Get, "orders/$id").body()

    /** Wallet checkouts left unpaid (not orders yet): offered as "Finish paying". */
    suspend fun unpaidOrders(): List<OrderSummary> = call(HttpMethod.Get, "orders/unpaid").body()

    /** Buyer or seller cancel, as the order state allows (refunds follow automatically). */
    suspend fun cancelOrder(id: String, reason: String) {
        call(HttpMethod.Post, "orders/$id/cancel", jsonOf("reason" to reason))
    }

    suspend fun confirmReceipt(id: String) {
        call(HttpMethod.Post, "orders/$id/confirm-receipt")
    }

    suspend fun ship(id: String) {
        call(HttpMethod.Post, "orders/$id/ship", jsonOf("weightKg" to 0.5))
    }

    suspend fun openDispute(orderId: String, description: String, evidenceMediaId: String) {
        call(
            HttpMethod.Post,
            "orders/$orderId/dispute",
            jsonOf("description" to description, "evidenceMediaIds" to listOf(evidenceMediaId)),
        )
    }

    // ---- chat -------------------------------------------------------------------------------
    suspend fun banners(placement: String = "explore"): List<Banner> =
        call(HttpMethod.Get, "banners") { parameter("placement", placement) }.body()

    suspend fun bannerClick(id: String) {
        call(HttpMethod.Post, "banners/$id/click")
    }

    suspend fun announcements(): List<Announcement> =
        call(HttpMethod.Get, "announcements") { parameter("platform", "android") }.body()

    /** type: view | click | dismiss (deduped per viewer on the server). */
    suspend fun announcementEvent(id: String, type: String) {
        call(HttpMethod.Post, "announcements/$id/events", jsonOf("type" to type))
    }

    /** Deals: sales ending within 3 days, soonest first. */
    suspend fun deals(): FeedPage = call(HttpMethod.Get, "deals").body()

    suspend fun myBoosts(): List<MyBoost> = call(HttpMethod.Get, "sellers/me/boosts").body()

    suspend fun myPromos(): List<PromoCode> = call(HttpMethod.Get, "sellers/me/promos").body()

    suspend fun createPromo(body: JsonObject): PromoCode = call(HttpMethod.Post, "sellers/me/promos", body).body()

    suspend fun setPromoActive(id: String, active: Boolean) {
        call(HttpMethod.Patch, "sellers/me/promos/$id", jsonOf("active" to active))
    }

    suspend fun sellerEarnings(): SellerEarnings = call(HttpMethod.Get, "sellers/me/earnings").body()

    suspend fun conversations(archived: Boolean = false): List<ConversationSummary> =
        call(HttpMethod.Get, "conversations") { if (archived) parameter("archived", "true") }.body()

    /** Archive / mute a chat for me only. */
    suspend fun chatSettings(conversationId: String, archived: Boolean? = null, muted: Boolean? = null) {
        call(HttpMethod.Post, "conversations/$conversationId/settings", jsonOf(*listOfNotNull(archived?.let { "archived" to it }, muted?.let { "muted" to it }).toTypedArray()))
    }

    /** Delete a chat for me (the other side keeps it). */
    suspend fun deleteChat(conversationId: String) {
        call(HttpMethod.Delete, "conversations/$conversationId")
    }

    suspend fun report(targetType: String, targetId: String, reason: String) {
        call(HttpMethod.Post, "reports", jsonOf("targetType" to targetType, "targetId" to targetId, "reason" to reason))
    }

    suspend fun block(userId: String) {
        call(HttpMethod.Post, "blocks", jsonOf("userId" to userId))
    }

    suspend fun startConversation(listingId: String): Created =
        call(HttpMethod.Post, "conversations", jsonOf("listingId" to listingId)).body()

    suspend fun messages(conversationId: String, before: String? = null): MessagePage =
        call(HttpMethod.Get, "conversations/$conversationId/messages") {
            if (before != null) parameter("before", before)
        }.body()

    /** Idempotent on [clientId]: a retry after a timeout returns the stored message, never a duplicate. */
    suspend fun sendMessage(conversationId: String, body: String, clientId: String, attachments: List<String> = emptyList()): Message =
        call(
            HttpMethod.Post,
            "conversations/$conversationId/messages",
            jsonOf("body" to body, "clientId" to clientId, "attachments" to attachments),
        ).body()

    /** Tells the other side we're typing (they see "typing…" briefly). */
    suspend fun typing(conversationId: String) {
        call(HttpMethod.Post, "conversations/$conversationId/typing", jsonOf())
    }

    suspend fun markRead(conversationId: String, upTo: String?) {
        call(HttpMethod.Post, "conversations/$conversationId/read", if (upTo != null) jsonOf("upTo" to upTo) else jsonOf())
    }

    suspend fun markDelivered(conversationId: String) {
        call(HttpMethod.Post, "conversations/$conversationId/delivered")
    }

    suspend fun unreadCount(): Int = call(HttpMethod.Get, "conversations/unread-count").body<UnreadCount>().count

    /**
     * Live chat events over Server-Sent Events, authenticated with the session bearer. Emits until
     * the server closes the stream or the network drops; callers reconnect with backoff.
     */
    fun chatEvents(): Flow<ChatEvent> = flow {
        val token = session.current() ?: throw ApiException(401, "UNAUTHORIZED", "Sign in to chat")
        http.prepareGet("$baseUrl/v1/conversations/stream") {
            bearerAuth(token)
            accept(ContentType.Text.EventStream)
            timeout {
                requestTimeoutMillis = HttpTimeoutConfig.INFINITE_TIMEOUT_MS
                socketTimeoutMillis = HttpTimeoutConfig.INFINITE_TIMEOUT_MS
            }
        }.execute { response ->
            if (!response.status.isSuccess()) throw ApiException(response.status.value, null, "Live chat unavailable")
            val channel = response.bodyAsChannel()
            val data = StringBuilder()
            while (true) {
                val line = channel.readUTF8Line() ?: break
                when {
                    line.startsWith("data:") -> data.append(line.removePrefix("data:").trimStart())
                    line.isEmpty() && data.isNotEmpty() -> {
                        runCatching { PikzuJson.decodeFromString<ChatEvent>(data.toString()) }.getOrNull()?.let { emit(it) }
                        data.clear()
                    }
                }
            }
        }
    }

    /** Make-an-offer on one listing or a bundle (max 5, same shop); amount is the total in paisa. */
    suspend fun makeOffer(conversationId: String, listingIds: List<String>, amountPaisa: Long) {
        call(HttpMethod.Post, "conversations/$conversationId/offers", jsonOf("listingIds" to listingIds, "amountPaisa" to amountPaisa))
    }

    suspend fun counterOffer(offerId: String, amountPaisa: Long) {
        call(HttpMethod.Post, "offers/$offerId/counter", jsonOf("amountPaisa" to amountPaisa))
    }

    suspend fun respondToOffer(offerId: String, accept: Boolean) {
        call(HttpMethod.Post, "offers/$offerId/${if (accept) "accept" else "decline"}")
    }
}

/** runCatching for API calls that never swallows coroutine cancellation. */
inline fun <T> apiCall(block: () -> T): Result<T> = try {
    Result.success(block())
} catch (e: kotlinx.coroutines.CancellationException) {
    throw e
} catch (e: Exception) {
    Result.failure(e)
}

fun Throwable.needsSignIn(): Boolean = this is ApiException && status == 401

fun Throwable.userMessage(): String = when (this) {
    // A 401 from a sign-in endpoint carries the real reason (e.g. Google token refused); a plain
    // 401 elsewhere means the session ended.
    is ApiException -> if (status == 401 && (code == null || message.isBlank() || message == "Unauthorized")) "Please sign in to continue." else message
    is java.io.IOException -> "No connection. Check your internet and try again."
    else -> "Something went wrong. Please try again."
}
