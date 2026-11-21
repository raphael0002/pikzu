package com.pikzu.feature.discover

import com.pikzu.core.network.Banner
import com.pikzu.core.network.TrendingTag
import android.app.Application
import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.datastore.preferences.core.edit
import androidx.datastore.preferences.core.stringPreferencesKey
import androidx.datastore.preferences.preferencesDataStore
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pikzu.core.network.Category
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.SearchFilters
import com.pikzu.core.network.Shop
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.userMessage
import kotlinx.coroutines.Job
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.booleanOrNull
import kotlinx.serialization.json.contentOrNull

// ---- pure helpers (unit-tested) ------------------------------------------------------------

/** Most recent first, case-insensitively de-duplicated, capped (case study: search history). */
fun pushRecent(recent: List<String>, query: String, max: Int = 8): List<String> {
    val q = query.trim()
    if (q.length < 2) return recent
    return (listOf(q) + recent.filterNot { it.equals(q, ignoreCase = true) }).take(max)
}

/** "new_with_tags" → "New with tags", "chestCm" → "Chest (cm)". */
fun humanize(raw: String): String {
    val spaced = raw.replace('_', ' ').replace(Regex("([a-z])([A-Z])"), "$1 $2").lowercase()
    val unit = Regex(" (cm|kg|mm)$").find(spaced)?.groupValues?.get(1)
    val base = if (unit != null) spaced.removeSuffix(" $unit") + " ($unit)" else spaced
    return base.replaceFirstChar(Char::uppercase)
}

private val SPEC_ORDER = listOf("size", "condition", "brand", "itemType", "garmentType", "color", "model")
private val VERBATIM = setOf("size", "brand", "model", "color", "flaws")

/** Spec tiles for the detail page: the buying-decision fields first, then the rest. */
fun specTiles(specs: Map<String, JsonElement>): List<Pair<String, String>> =
    specs.entries
        .mapNotNull { (key, value) ->
            val primitive = value as? JsonPrimitive ?: return@mapNotNull null
            val text = primitive.booleanOrNull?.let { if (it) "Yes" else "No" } ?: primitive.contentOrNull ?: return@mapNotNull null
            if (text.isBlank()) null else key to text
        }
        .sortedBy { (key, _) -> SPEC_ORDER.indexOf(key).let { if (it < 0) Int.MAX_VALUE else it } }
        .map { (key, text) -> humanize(key) to if (key in VERBATIM) text else humanize(text) }

// ---- recent searches -----------------------------------------------------------------------

private val Context.searchStore by preferencesDataStore("search")
private val RECENT = stringPreferencesKey("recent")

class RecentSearches(private val context: Context) {
    suspend fun load(): List<String> = context.searchStore.data.first()[RECENT]?.split('\n')?.filter(String::isNotBlank).orEmpty()

    suspend fun save(list: List<String>) {
        context.searchStore.edit { it[RECENT] = list.joinToString("\n") }
    }
}

// ---- Explore --------------------------------------------------------------------------------

data class ExploreState(
    val loading: Boolean = true,
    val categories: List<Category> = emptyList(),
    val fresh: List<ListingCard> = emptyList(),
    val budget: List<ListingCard> = emptyList(),
    val unread: Int = 0,
    val error: String? = null,
    val refreshing: Boolean = false,
    /** Fresh drops are paged: everything listed, newest first, loaded as the grid nears its end. */
    val freshTotal: Int = 0,
    val loadingMore: Boolean = false,
    /** A rail from the personalised feed, and the tags people use most this week. */
    val forYou: List<ListingCard> = emptyList(),
    val tags: List<TrendingTag> = emptyList(),
    val banners: List<Banner> = emptyList(),
    /** Deals: sales ending within 3 days, soonest first. */
    val deals: List<ListingCard> = emptyList(),
)

private const val EXPLORE_PAGE = 20

class ExploreViewModel(private val api: PikzuApi) : ViewModel() {
    var state by mutableStateOf(ExploreState())
        private set

    init {
        load()
    }

    fun load(pull: Boolean = false) {
        state = state.copy(loading = state.fresh.isEmpty(), refreshing = pull, error = null)
        viewModelScope.launch {
            apiCall {
                coroutineScope {
                    val categories = async { api.categories() }
                    val fresh = async { api.search("", SearchFilters(sort = "newest"), limit = EXPLORE_PAGE) }
                    val budget = async { api.search("", SearchFilters(maxPrice = 2000, sort = "price_asc"), limit = 12).items }
                    val unread = async { runCatching { api.notifications().count { it.readAt == null } }.getOrDefault(0) }
                    val forYou = async { runCatching { api.feed("for_you", null, limit = 10).items }.getOrDefault(emptyList()) }
                    val tags = async { runCatching { api.trendingHashtags(10) }.getOrDefault(emptyList()) }
                    val banners = async { runCatching { api.banners() }.getOrDefault(emptyList()) }
                    val deals = async { runCatching { api.deals().items }.getOrDefault(emptyList()) }
                    val page = fresh.await()
                    state = ExploreState(
                        false, categories.await(), page.items, budget.await(), unread.await(),
                        freshTotal = page.total, forYou = forYou.await(), tags = tags.await(), banners = banners.await(), deals = deals.await(),
                    )
                }
            }.onFailure { state = state.copy(loading = false, refreshing = false, error = it.userMessage()) }
        }
    }

    fun bannerClicked(banner: Banner) {
        viewModelScope.launch { runCatching { api.bannerClick(banner.id) } }
    }

    /** Next page of fresh drops; a no-op while one is loading or once everything is in. */
    fun loadMore() {
        val s = state
        if (s.loading || s.loadingMore || !hasMore(s.fresh.size, s.freshTotal)) return
        state = s.copy(loadingMore = true)
        viewModelScope.launch {
            apiCall { api.search("", SearchFilters(sort = "newest"), limit = EXPLORE_PAGE, offset = s.fresh.size) }
                .onSuccess { page ->
                    val seen = state.fresh.mapTo(HashSet()) { it.id }
                    state = state.copy(fresh = state.fresh + page.items.filter { it.id !in seen }, freshTotal = page.total, loadingMore = false)
                }
                .onFailure { state = state.copy(loadingMore = false) }
        }
    }

    fun toggleSave(card: ListingCard, onSignIn: () -> Unit) {
        val updated = card.copy(saved = !card.saved)
        fun swap(c: ListingCard) {
            state = state.copy(
                fresh = state.fresh.map { if (it.id == c.id) c else it },
                budget = state.budget.map { if (it.id == c.id) c else it },
            )
        }
        swap(updated)
        viewModelScope.launch {
            apiCall { api.setSaved(card.id, updated.saved) }.onFailure {
                swap(card)
                if (it.needsSignIn()) onSignIn()
            }
        }
    }
}

// ---- Search ---------------------------------------------------------------------------------

data class SearchState(
    val query: String = "",
    val filters: SearchFilters = SearchFilters(),
    val results: List<ListingCard> = emptyList(),
    val total: Int = 0,
    val searched: Boolean = false,
    val loading: Boolean = false,
    val recent: List<String> = emptyList(),
    val error: String? = null,
    /** (slug, English name) for suggestions and the category filter. */
    val categories: List<Pair<String, String>> = emptyList(),
    val loadingMore: Boolean = false,
    /** Closest matches shown because nothing matched the price/size/condition read from the words. */
    val relaxed: Boolean = false,
    /** Popular searches starting with what's typed (typeahead). */
    val related: List<String> = emptyList(),
    val trendingTags: List<String> = emptyList(),
    /** Top, Shops, Videos or Hashtags (like TikTok's search tabs). */
    val tab: SearchTab = SearchTab.Top,
    /** Shops and hashtags for the query (Top shows a few, the Shops and Hashtags tabs all). */
    val shops: List<com.pikzu.core.network.ShopHit> = emptyList(),
    val hashtags: List<com.pikzu.core.network.TrendingTag> = emptyList(),
)

enum class SearchTab(val label: String, val key: String) { Top("Top", "top"), Shops("Shops", "shops"), Videos("Videos", "videos"), Hashtags("Hashtags", "hashtags") }

class SearchViewModel(app: Application, private val api: PikzuApi, initialCategory: String?, initialQuery: String? = null) : AndroidViewModel(app) {
    private val recentStore = RecentSearches(app)
    private var job: Job? = null
    var state by mutableStateOf(SearchState(query = initialQuery.orEmpty(), filters = SearchFilters(category = initialCategory)))
        private set
    private var suggestJob: Job? = null

    init {
        viewModelScope.launch {
            val recent = recentStore.load()
            state = state.copy(recent = recent)
        }
        viewModelScope.launch {
            apiCall { api.categories() }.onSuccess { list -> state = state.copy(categories = list.map { it.slug to it.name.en }) }
        }
        viewModelScope.launch {
            apiCall { api.trendingHashtags() }.onSuccess { tags -> state = state.copy(trendingTags = tags.map { it.tag }) }
        }
        if (initialCategory != null || !initialQuery.isNullOrBlank()) run(debounce = false)
    }

    /** Next page when the grid nears its end; a no-op while loading or once everything is in. */
    fun loadMore() {
        val s = state
        if (!s.searched || s.loading || s.loadingMore || !hasMore(s.results.size, s.total)) return
        state = s.copy(loadingMore = true)
        viewModelScope.launch {
            apiCall { api.search(s.query, s.filters, offset = s.results.size) }
                .onSuccess { page ->
                    if (state.query != s.query || state.filters != s.filters) return@onSuccess
                    val seen = state.results.mapTo(HashSet()) { it.id }
                    state = state.copy(results = state.results + page.items.filter { it.id !in seen }, total = page.total, loadingMore = false)
                }
                .onFailure { state = state.copy(loadingMore = false) }
        }
    }

    fun onQuery(query: String) {
        state = state.copy(query = query)
        run(debounce = true)
        suggestJob?.cancel()
        val prefix = query.trim()
        if (prefix.length < 2) {
            state = state.copy(related = emptyList())
            return
        }
        suggestJob = viewModelScope.launch {
            delay(150)
            apiCall { api.suggest(prefix) }.onSuccess { s ->
                if (state.query.trim() == prefix) state = state.copy(related = s.queries.filter { it != prefix.lowercase() })
            }
        }
    }

    /** Search by photo: results replace the list; the query box shows that it's a photo search. */
    fun searchByPhoto(jpeg: ByteArray) {
        state = state.copy(query = "", loading = true, searched = true, error = null)
        viewModelScope.launch {
            apiCall { api.searchByPhoto(jpeg) }
                .onSuccess { page -> state = state.copy(results = page.items, total = page.items.size, loading = false, relaxed = false) }
                .onFailure { state = state.copy(loading = false, error = it.userMessage()) }
        }
    }

    fun submit(query: String = state.query) {
        state = state.copy(query = query, recent = pushRecent(state.recent, query))
        viewModelScope.launch { recentStore.save(state.recent) }
        run(debounce = false)
    }

    fun clearRecent() {
        state = state.copy(recent = emptyList())
        viewModelScope.launch { recentStore.save(emptyList()) }
    }

    fun setTab(tab: SearchTab) {
        if (tab == state.tab) return
        state = state.copy(tab = tab)
        run(debounce = false)
    }

    fun setFilters(filters: SearchFilters) {
        state = state.copy(filters = filters)
        run(debounce = false)
    }

    private fun run(debounce: Boolean) {
        job?.cancel()
        val (query, filters) = state.query to state.filters
        if (query.isBlank() && filters.category == null && filters.active == 0) {
            state = state.copy(results = emptyList(), total = 0, searched = false, loading = false)
            return
        }
        job = viewModelScope.launch {
            if (debounce) delay(300)
            state = state.copy(loading = true, error = null)
            // Shops and hashtags come from the unified search; videos keep the filtered listing search.
            val tab = state.tab
            val people = if (query.isNotBlank() && tab != SearchTab.Videos) {
                viewModelScope.async { apiCall { api.searchAll(query, tab.key, limit = if (tab == SearchTab.Top) 5 else 30) }.getOrNull() }
            } else {
                null
            }
            val videos = if (tab == SearchTab.Top || tab == SearchTab.Videos) apiCall { api.search(query, filters) } else null
            val unified = people?.await()
            // Top: a shop's own videos come first when the query names a shop — but not when
            // filters or a sort are set (they aren't filtered, so they'd look like filters failed).
            val shopVideos = if (filters.active == 0) unified?.videos.orEmpty() else emptyList()
            videos?.onFailure { state = state.copy(loading = false, error = it.userMessage()) }
            val page = videos?.getOrNull()
            val merged = if (page != null) (shopVideos + page.items).distinctBy { it.id } else shopVideos
            state = state.copy(
                results = if (tab == SearchTab.Top || tab == SearchTab.Videos) merged else state.results,
                total = page?.total?.let { it + (merged.size - page.items.size).coerceAtLeast(0) } ?: merged.size,
                relaxed = page?.relaxed ?: false,
                shops = unified?.shops.orEmpty(),
                hashtags = unified?.hashtags.orEmpty(),
                searched = true,
                loading = false,
            )
        }
    }
}

// ---- Listing detail -------------------------------------------------------------------------

class ListingViewModel(private val listingId: String, private val api: PikzuApi) : ViewModel() {
    var listing by mutableStateOf(ListingPeek.get(listingId))
        private set
    var error by mutableStateOf<String?>(null)
        private set

    init {
        viewModelScope.launch {
            apiCall { api.listing(listingId) }
                .onSuccess { listing = it }
                .onFailure { if (listing == null) error = it.userMessage() }
        }
    }

    /** Visually similar items for "More like this" (empty when photo search is off). */
    var similar by mutableStateOf<List<ListingCard>>(emptyList())
        private set

    fun loadSimilar() {
        if (similar.isNotEmpty()) return
        viewModelScope.launch { apiCall { api.similar(listingId) }.onSuccess { similar = it.items } }
    }

    /** Owner: delete = archive for 30 days (restorable from Seller hub › Archived). */
    fun archive(onDone: () -> Unit) {
        viewModelScope.launch {
            apiCall { api.archiveListing(listingId) }.onSuccess { onDone() }.onFailure { error = it.userMessage() }
        }
    }

    fun toggleSave(onSignIn: () -> Unit) {
        val card = listing ?: return
        listing = card.copy(saved = !card.saved)
        viewModelScope.launch {
            apiCall { api.setSaved(card.id, !card.saved) }.onFailure {
                listing = card
                if (it.needsSignIn()) onSignIn()
            }
        }
    }
}

// ---- Shop -----------------------------------------------------------------------------------

class ShopViewModel(private val handle: String, private val api: PikzuApi) : ViewModel() {
    var shop by mutableStateOf<Shop?>(null)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    /** The signed-in seller is looking at their own shop: they can change the logo here. */
    var own by mutableStateOf(false)
        private set
    var uploadingLogo by mutableStateOf(false)
        private set

    /** Owner only: all their listings (any status). */
    var mine by mutableStateOf<List<ListingCard>?>(null)
        private set

    /** Delete = archive (restorable for 30 days from Seller hub). */
    fun archive(listingId: String) {
        viewModelScope.launch {
            apiCall { api.archiveListing(listingId) }
                .onSuccess {
                    mine = mine?.filterNot { it.id == listingId }
                    shop = shop?.let { s -> s.copy(listings = s.listings.filterNot { it.id == listingId }) }
                }
                .onFailure { error = it.userMessage() }
        }
    }

    init {
        viewModelScope.launch {
            apiCall { api.shop(handle) }.onSuccess { shop = it }.onFailure { error = it.userMessage() }
        }
        viewModelScope.launch {
            apiCall { api.me() }.onSuccess { me ->
                own = me.seller?.handle.equals(handle, ignoreCase = true)
                // The owner sees everything they listed, including items still in review.
                if (own) mine = runCatching { api.myListings() }.getOrNull()
            }
        }
    }

    /** New shop logo (already cropped): upload, save, show at once. */
    fun setLogo(bytes: ByteArray) {
        uploadingLogo = true
        viewModelScope.launch {
            apiCall {
                val url = api.uploadPhoto(bytes, "shop")
                api.setShopAvatar(url)
                shop = shop?.copy(avatarUrl = url)
            }.onFailure { error = it.userMessage() }
            uploadingLogo = false
        }
    }

    fun toggleFollow(onSignIn: () -> Unit) {
        val current = shop ?: return
        val follow = !current.following
        shop = current.copy(following = follow, followers = current.followers + if (follow) 1 else -1)
        viewModelScope.launch {
            apiCall { api.setFollowing(handle, follow) }.onFailure {
                shop = current
                if (it.needsSignIn()) onSignIn() else error = it.userMessage()
            }
        }
    }
}

// ---- Saved ----------------------------------------------------------------------------------

class SavedViewModel(private val api: PikzuApi) : ViewModel() {
    var items by mutableStateOf<List<ListingCard>?>(null)
        private set
    var needsSignIn by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    fun load() {
        viewModelScope.launch {
            apiCall { api.savedListings() }
                .onSuccess { items = it }
                .onFailure { if (it.needsSignIn()) needsSignIn = true else error = it.userMessage() }
        }
    }

    fun unsave(card: ListingCard) {
        val before = items
        items = before?.filterNot { it.id == card.id }
        viewModelScope.launch { apiCall { api.setSaved(card.id, false) }.onFailure { items = before } }
    }
}
