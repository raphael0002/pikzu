package com.pikzu.feature.feed

import com.pikzu.core.designsystem.FeedSkeleton
import com.pikzu.core.designsystem.PikzuRefreshBox
import com.pikzu.core.designsystem.SaleRed
import com.pikzu.core.designsystem.saleEndsLabel
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.material3.TextButton
import androidx.compose.material3.Button
import androidx.compose.material3.FilterChip
import com.pikzu.core.designsystem.categoryIcon
import com.pikzu.core.network.Category
import com.pikzu.core.designsystem.compactCount
import com.pikzu.core.designsystem.WasPrice
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SegmentedButton
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Fullscreen
import androidx.compose.material.icons.rounded.Add
import androidx.compose.animation.core.Spring
import androidx.compose.foundation.pager.HorizontalPager
import com.pikzu.core.network.shareUrl
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.ListItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material.icons.rounded.Category
import androidx.compose.material.icons.rounded.VisibilityOff
import androidx.compose.material.icons.rounded.MoreHoriz
import com.pikzu.core.network.thumbUrl
import com.pikzu.core.network.cldSized
import androidx.compose.material.icons.rounded.Map
import com.pikzu.core.maps.requestCoarseLocation
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import com.pikzu.core.designsystem.ShareContent
import com.pikzu.core.designsystem.ShareSheet
import android.Manifest
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.pager.VerticalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.ChatBubble
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.LocationOn
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Reply
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material.icons.rounded.VideoLibrary
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.key
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shadow
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.viewModelScope
import androidx.media3.common.util.UnstableApi
import androidx.media3.ui.compose.ContentFrame
import androidx.media3.ui.compose.SURFACE_TYPE_TEXTURE_VIEW
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.Avatar
import com.pikzu.core.designsystem.BlurHashImage
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuTheme
import com.pikzu.core.designsystem.PikzuTokens
import com.pikzu.core.designsystem.SaveButton
import com.pikzu.core.designsystem.VerifiedBadge
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.designsystem.glass
import com.pikzu.core.network.BuildConfig
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.resolveMediaUrl
import com.pikzu.core.network.userMessage
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel

data class FeedState(
    val tab: String = "for_you",
    val items: List<ListingCard> = emptyList(),
    val cursor: String? = null,
    val end: Boolean = false,
    val loading: Boolean = false,
    val error: String? = null,
    /** Nearby was picked but there is no location yet (no permission, or no fix). */
    val needsLocation: Boolean = false,
    /** Bumped on refresh: the pager restarts at the first clip. */
    val generation: Int = 0,
    val refreshing: Boolean = false,
)

private val TABS = listOf("for_you" to "For you", "nearby" to "Nearby", "following" to "Following")

class FeedViewModel(private val api: PikzuApi, private val context: Context) : ViewModel() {
    var state by mutableStateOf(FeedState())
        private set

    var muted by mutableStateOf(FeedPrefs.muted(context))
        private set

    /** The user tapped pause; resuming the screen must not override that. */
    var userPaused by mutableStateOf(false)
        private set

    /** Lives as long as the feed's back-stack entry: tab switches never rebuild or re-buffer it. */
    val player = FeedPlayer(context)
    private var budget = networkBudget(context)
    private var location: Pair<Double, Double>? = null
    private var page = 0

    init {
        applyBudget()
        applyMute()
        loadMore()
    }

    fun selectTab(tab: String) {
        if (tab == state.tab) return
        state = FeedState(tab = tab)
        restart()
    }

    fun refresh() {
        state = FeedState(tab = state.tab, generation = state.generation + 1, refreshing = true)
        restart()
    }

    private fun restart() {
        player.reset()
        page = 0
        userPaused = false
        applyBudget()
        loadMore()
    }

    private fun applyBudget() {
        budget = networkBudget(context)
        player.preloadDepth = preloadDepth(budget)
    }

    fun onLocation(lat: Double, lng: Double) {
        location = lat to lng
        if (state.tab == "nearby") refresh()
    }

    fun onLocationUnavailable(reason: String) {
        state = state.copy(loading = false, needsLocation = true, error = reason)
    }

    fun loadMore() {
        if (state.loading || state.end) return
        val tab = state.tab
        val at = location
        if (tab == "nearby" && at == null) {
            state = state.copy(needsLocation = true)
            return
        }
        state = state.copy(loading = true, error = null, needsLocation = false)
        viewModelScope.launch {
            apiCall { api.feed(tab, state.cursor, at?.first, at?.second) }
                .onSuccess { result ->
                    if (state.tab != tab) return@onSuccess
                    // Only playable clips reach the pager, and never the same listing twice (pager keys).
                    val seen = state.items.mapTo(HashSet()) { it.id }
                    val fresh = result.items.filter { card ->
                        card.id !in seen && (card.hasClip() || card.images.isNotEmpty())
                    }
                    player.append(fresh.map { it.id to (pickRendition(it.media, budget, hasHevcDecoder) ?: "") })
                    val first = state.items.isEmpty()
                    state = state.copy(items = state.items + fresh, cursor = result.nextCursor, end = result.nextCursor == null, loading = false, refreshing = false)
                    if (first && fresh.isNotEmpty()) player.play(0)
                }
                .onFailure { state = state.copy(loading = false, refreshing = false, error = it.userMessage()) }
        }
    }

    fun onPage(index: Int) {
        if (index != page) {
            state.items.getOrNull(page)?.let { watched(it, player.player.currentPosition) }
            page = index
            userPaused = false
        }
        player.play(index)
        if (index >= state.items.size - 3) loadMore()
    }

    fun togglePause() {
        userPaused = !userPaused
        if (userPaused) player.player.pause() else player.player.play()
    }

    fun resume() {
        if (!userPaused) player.player.play()
    }

    fun toggleMute() {
        muted = !muted
        FeedPrefs.setMuted(context, muted)
        applyMute()
    }

    private fun applyMute() {
        player.player.volume = if (muted) 0f else 1f
    }

    /** 0.5x / 1x / 1.5x / 2x from the clip menu. */
    var speed by mutableFloatStateOf(1f)
        private set

    fun changeSpeed(value: Float) {
        speed = value
        player.speed = value
    }

    /** Clear display: hides captions, card and rail so only the video shows (tap to bring back). */
    var clearDisplay by mutableStateOf(false)

    /** Optimistic save toggle; rolls back and asks for sign-in when the session is missing. */
    fun toggleSave(card: ListingCard, onSignIn: () -> Unit) = setSaved(card, !card.saved, onSignIn)

    /** Double-tap only ever saves (never unsaves), like every short-video app. */
    fun save(card: ListingCard, onSignIn: () -> Unit) {
        if (!card.saved) setSaved(card, true, onSignIn)
    }

    private fun setSaved(card: ListingCard, saved: Boolean, onSignIn: () -> Unit) {
        replace(card.copy(saved = saved, saveCount = (card.saveCount + if (saved) 1 else -1).coerceAtLeast(0)))
        viewModelScope.launch {
            apiCall { api.setSaved(card.id, saved) }.onFailure {
                replace(card)
                if (it.needsSignIn()) onSignIn()
            }
        }
    }

    /** Follow from the feed: every clip of that shop updates at once; rolls back on failure. */
    fun follow(card: ListingCard, onSignIn: () -> Unit) {
        if (card.seller.following || card.seller.mine) return
        val before = state.items
        state = state.copy(items = withFollowing(state.items, card.seller.id, following = true))
        viewModelScope.launch {
            apiCall { api.setFollowing(card.seller.handle, true) }.onFailure {
                state = state.copy(items = before)
                if (it.needsSignIn()) onSignIn()
            }
        }
    }

    private fun watched(card: ListingCard, watchedMs: Long) {
        val duration = card.media?.durationMs ?: Long.MAX_VALUE
        viewModelScope.launch { apiCall { api.recordView(card.id, watchedMs, completed = watchedMs >= duration - 500) } }
    }

    /** "Not interested": drop matching upcoming clips now, and tell the server for future feeds. */
    fun notInterested(card: ListingCard, reason: String, onSignIn: () -> Unit) {
        val drop = clipsToHide(state.items, page, card.id, reason, seller = { it.seller.id }, category = { it.categorySlug }, id = { it.id })
        if (drop.isEmpty()) return
        player.remove(drop)
        state = state.copy(items = state.items.filter { it.id !in drop })
        page = page.coerceAtMost((state.items.size - 1).coerceAtLeast(0))
        player.play(page)
        if (page >= state.items.size - 3) loadMore()
        viewModelScope.launch {
            apiCall { api.notInterested(card.id, reason) }.onFailure { if (it.needsSignIn()) onSignIn() }
        }
    }

    private fun replace(card: ListingCard) {
        state = state.copy(items = state.items.map { if (it.id == card.id) card else it })
    }

    override fun onCleared() = player.release()
}


fun sellerBadgeLabel(badge: String): String = when (badge) {
    "top_seller" -> "Top seller"
    "trusted" -> "Trusted"
    else -> "New seller"
}

/**
 * Home: full-screen vertical clips, video first. Always dark. Overlays are kept to three quiet
 * zones (tabs on top, a slim action rail on the right, seller + price + Buy bottom-left) over a
 * seekable progress line that sits just above the floating navigation.
 */
@Composable
fun FeedScreen(
    onBuy: (listingId: String) -> Unit,
    onMessage: (listingId: String) -> Unit,
    onOpenListing: (ListingCard) -> Unit,
    onOpenShop: (handle: String) -> Unit,
    onSearch: () -> Unit,
    onSignIn: () -> Unit,
    onNearbyMap: () -> Unit,
    onShareToChat: (ListingCard) -> Unit = {},
    onTag: (String) -> Unit = {},
    /** Bumped when Home is tapped while already on Home: refresh to the newest feed. */
    refreshSignal: Int = 0,
    /** False while another screen covers Home: the feed stays composed (instant return) but paused. */
    visible: Boolean = true,
    viewModel: FeedViewModel = koinViewModel(),
) = PikzuTheme(darkTheme = true) {
    val state = viewModel.state
    LaunchedEffect(refreshSignal) { if (refreshSignal > 0) viewModel.refresh() }
    val context = LocalContext.current
    LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { viewModel.player.player.pause() }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { if (visible) viewModel.resume() }
    LaunchedEffect(visible) { if (visible) viewModel.resume() else viewModel.player.player.pause() }

    fun locate() = requestCoarseLocation(context) { loc ->
        if (loc != null) {
            viewModel.onLocation(loc.lat, loc.lng)
        } else {
            viewModel.onLocationUnavailable("Turn on location to see items near you.")
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) locate() else viewModel.onLocationUnavailable("Allow your rough location to see items near you.")
    }
    fun askLocation() {
        if (ContextCompat.checkSelfPermission(context, Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED) {
            locate()
        } else {
            permission.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
        }
    }
    LaunchedEffect(state.tab, state.needsLocation) {
        if (state.tab == "nearby" && state.needsLocation && state.error == null) askLocation()
    }

    var sharing by remember { mutableStateOf<ListingCard?>(null) }
    var moreFor by remember { mutableStateOf<ListingCard?>(null) }
    // Pull down on the first clip to refresh (the pager hands over its overscroll).
    PikzuRefreshBox(isRefreshing = state.refreshing, onRefresh = viewModel::refresh, modifier = Modifier.fillMaxSize().background(Color.Black)) {
    Box(Modifier.fillMaxSize()) {
        when {
            // Hidden: no shimmer or empty-state animation ticking behind other screens.
            state.items.isEmpty() && !visible -> Unit
            state.items.isEmpty() && state.loading -> FeedSkeleton()
            state.items.isEmpty() -> EmptyState(
                icon = when (state.tab) {
                    "following" -> Icons.Rounded.Storefront
                    "nearby" -> Icons.Rounded.LocationOn
                    else -> Icons.Rounded.VideoLibrary
                },
                title = when {
                    state.needsLocation -> "Find items near you"
                    state.error != null -> "Couldn't load clips"
                    state.tab == "following" -> "No drops from your shops yet"
                    state.tab == "nearby" -> "Nothing listed nearby yet"
                    else -> "No clips yet"
                },
                body = state.error ?: when (state.tab) {
                    "following" -> "Follow shops you like and their new clips land here first."
                    "nearby" -> "Items within a short ride of you show up here."
                    else -> "New listings appear here the moment they're approved."
                },
                action = when {
                    state.needsLocation -> "Use my location"
                    state.error != null -> "Try again"
                    else -> "Explore shops"
                },
                onAction = when {
                    state.needsLocation -> ::askLocation
                    state.error != null -> viewModel::refresh
                    else -> onSearch
                },
                modifier = Modifier.align(Alignment.Center),
            )
            else -> key(state.tab, state.generation) {
                val pager = rememberPagerState(pageCount = { state.items.size })
                // The clip switches once a swipe has settled, not halfway through it: the player swap
                // (surface, source, prepare) never lands inside the swipe animation.
                LaunchedEffect(pager) { snapshotFlow { pager.settledPage }.collect(viewModel::onPage) }
                VerticalPager(state = pager, modifier = Modifier.fillMaxSize(), beyondViewportPageCount = 1, key = { state.items[it].id }) { page ->
                    val card = state.items[page]
                    ClipPage(
                        card = card,
                        active = pager.settledPage == page,
                        visible = visible,
                        viewModel = viewModel,
                        onBuy = { onBuy(card.id) },
                        onMessage = { onMessage(card.id) },
                        onOpen = { onOpenListing(card) },
                        onShop = { onOpenShop(card.seller.handle) },
                        onShare = { sharing = card },
                        onSignIn = onSignIn,
                        onMore = { moreFor = card },
                        onTag = onTag,
                    )
                }
            }
        }

        moreFor?.let { card ->
            ClipMenuSheet(
                card = card,
                speed = viewModel.speed,
                onSpeed = viewModel::changeSpeed,
                onClearDisplay = {
                    moreFor = null
                    viewModel.clearDisplay = true
                },
                onSave = { viewModel.toggleSave(card, onSignIn) },
                onShare = {
                    moreFor = null
                    sharing = card
                },
                onDismiss = { moreFor = null },
            ) { reason ->
                moreFor = null
                viewModel.notInterested(card, reason, onSignIn)
            }
        }

        sharing?.let { card ->
            ShareSheet(
                ShareContent(
                    title = card.title,
                    subtitle = formatNpr(card.nowPaisa),
                    link = shareUrl(BuildConfig.WEB_URL, card.seller.handle, card.slug),
                    imageUrl = card.thumbUrl(320),
                ),
                onDismiss = { sharing = null },
                onChat = { onShareToChat(card) },
            )
        }

        if (!viewModel.clearDisplay) FeedTopBar(
            selected = state.tab,
            onSelect = viewModel::selectTab,
            onSearch = onSearch,
            onMap = onNearbyMap,
            modifier = Modifier.align(Alignment.TopCenter),
        )
    }
    }
}

@Composable
private fun FeedTopBar(selected: String, onSelect: (String) -> Unit, onSearch: () -> Unit, onMap: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 12.dp, vertical = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        // On Nearby the left slot opens the map; elsewhere it balances the search button.
        Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
            androidx.compose.animation.AnimatedVisibility(selected == "nearby", enter = scaleIn() + fadeIn(), exit = scaleOut() + fadeOut()) {
                IconButton(onClick = onMap, modifier = Modifier.size(48.dp)) {
                    Icon(Icons.Rounded.Map, contentDescription = "Nearby on a map", tint = Color.White, modifier = Modifier.size(26.dp))
                }
            }
        }
        Row(Modifier.weight(1f), horizontalArrangement = Arrangement.Center) {
            TABS.forEach { (key, label) -> FeedTab(label, key == selected) { onSelect(key) } }
        }
        IconButton(onClick = onSearch, modifier = Modifier.size(48.dp)) {
            Icon(Icons.Rounded.Search, contentDescription = "Search", tint = Color.White, modifier = Modifier.size(26.dp))
        }
    }
}

private val OverlayText = TextStyle(shadow = Shadow(Color.Black.copy(alpha = 0.8f), Offset(0f, 2f), 12f))

@Composable
private fun FeedTab(label: String, selected: Boolean, onClick: () -> Unit) {
    val alpha by animateFloatAsState(if (selected) 1f else 0.62f, tween(150), label = "feedTab")
    val bar by animateDpAsState(if (selected) 18.dp else 0.dp, spring(stiffness = 900f), label = "feedTabBar")
    Column(
        Modifier
            .clip(RoundedCornerShape(12.dp))
            .clickable(role = Role.Tab, onClick = onClick)
            .padding(horizontal = 10.dp, vertical = 8.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
    ) {
        Text(
            label,
            color = Color.White.copy(alpha = alpha),
            style = MaterialTheme.typography.titleMedium.merge(OverlayText),
            fontWeight = if (selected) FontWeight.ExtraBold else FontWeight.SemiBold,
        )
        Spacer(Modifier.height(4.dp))
        Box(Modifier.width(bar).height(3.dp).clip(CircleShape).background(Color.White))
    }
}

@OptIn(UnstableApi::class)
@Composable
private fun ClipPage(
    card: ListingCard,
    active: Boolean,
    visible: Boolean,
    viewModel: FeedViewModel,
    onBuy: () -> Unit,
    onMessage: () -> Unit,
    onOpen: () -> Unit,
    onShop: () -> Unit,
    onShare: () -> Unit,
    onSignIn: () -> Unit,
    onMore: () -> Unit,
    onTag: (String) -> Unit,
) {
    val scope = rememberCoroutineScope()
    val burst = remember { Animatable(0f) }
    var heartAt by remember { mutableStateOf(Offset.Zero) }
    var scrubbing by remember { mutableStateOf(false) }
    val chrome by animateFloatAsState(if (scrubbing) 0f else 1f, tween(160), label = "chrome")
    val density = LocalDensity.current

    Box(
        Modifier
            .fillMaxSize()
            .pointerInput(card.id, active) {
                detectTapGestures(
                    onTap = {
                        when {
                            viewModel.clearDisplay -> viewModel.clearDisplay = false
                            active && card.hasClip() -> viewModel.togglePause()
                        }
                    },
                    onDoubleTap = { at ->
                        viewModel.save(card, onSignIn)
                        heartAt = at
                        scope.launch {
                            burst.snapTo(0f)
                            burst.animateTo(1f, spring(dampingRatio = 0.45f, stiffness = 320f))
                            delay(300)
                            burst.animateTo(0f, tween(180))
                        }
                    },
                    onLongPress = { if (active) onMore() },
                )
            },
    ) {
        val photos = !card.hasClip()
        val gallery = rememberPagerState(pageCount = { card.images.size })
        // Media runs from just below the status bar to the very bottom (under the floating tab bar).
        Box(Modifier.fillMaxSize().statusBarsPadding()) {
        if (photos) {
            // Photo post: swipe left/right through the photos (the feed pager swipes up/down).
            // Every photo of the post is composed up front (posts have at most 8), so a fast fling
            // never lands on a blank page; a tiny cached thumbnail shows while the full one loads.
            HorizontalPager(gallery, Modifier.fillMaxSize(), key = { it }, beyondViewportPageCount = card.images.size) { i ->
                Box(Modifier.fillMaxSize().background(Color.Black)) {
                    // A 64 px thumbnail scaled up is already soft: no blur pass (a GPU blur per photo
                    // of every composed post cost frames while swiping).
                    AsyncImage(cldSized(card.images[i], 64), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                    AsyncImage(cldSized(card.images[i], 1080), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                }
            }
        } else {
            // Instant colour from the blurhash, then the poster, then video.
            BlurHashImage(card.media?.blurhash, Modifier.fillMaxSize())
            val poster = card.media?.poster?.let(::resolveMediaUrl)
            // Every composed clip page keeps its own video view; only the active one holds the
            // player. A swipe just moves the player to a view that already exists (creating one
            // mid-swipe was the hitch). The poster covers each view until its first frame.
            ContentFrame(
                player = if (active) viewModel.player.player else null,
                modifier = Modifier.fillMaxSize(),
                surfaceType = SURFACE_TYPE_TEXTURE_VIEW,
                contentScale = ContentScale.Crop,
                shutter = { AsyncImage(poster, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) },
            )
        }
        }

        // Light scrims, only where text sits, so the video stays clear edge to edge (text also
        // carries its own shadow).
        Box(Modifier.fillMaxWidth().fillMaxHeight(0.10f).background(Brush.verticalGradient(listOf(Color.Black.copy(alpha = 0.28f), Color.Transparent))))
        Box(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().fillMaxHeight(0.28f)
                .background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.5f)))),
        )

        AnimatedVisibility(active && viewModel.userPaused, Modifier.align(Alignment.Center), enter = scaleIn() + fadeIn(), exit = scaleOut() + fadeOut()) {
            Box(Modifier.size(76.dp).glass(), contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.PlayArrow, contentDescription = "Play", tint = Color.White, modifier = Modifier.size(44.dp))
            }
        }
        // Double-tap heart, where the finger landed.
        val heart = 96.dp
        Icon(
            Icons.Rounded.Favorite,
            contentDescription = null,
            tint = Color(0xFFFF4D6D),
            modifier = Modifier
                .offset {
                    val half = with(density) { (heart / 2).toPx() }
                    IntOffset((heartAt.x - half).roundToInt(), (heartAt.y - half).roundToInt())
                }
                .size(heart)
                .graphicsLayer {
                    val s = 0.5f + burst.value * 0.7f
                    scaleX = s
                    scaleY = s
                    alpha = burst.value
                    rotationZ = -10f
                },
        )

        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(bottom = FEED_OVERLAY_BOTTOM),
        ) {
            // Caption and a compact product card on the left; the rail sits beside them, its last
            // button level with the card, so neither covers the other.
            Row(Modifier.fillMaxWidth().graphicsLayer { alpha = if (viewModel.clearDisplay) 0f else chrome }, verticalAlignment = Alignment.Bottom) {
                Column(Modifier.weight(1f).padding(start = 12.dp, end = 4.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    ClipInfo(card, onShop, onTag, Modifier.padding(start = 4.dp))
                    ProductCard(card, onOpen, onBuy)
                }
                ActionRail(card, viewModel, onShop, onMessage, onShare, onSignIn, onMore, Modifier.padding(end = 6.dp))
            }
            if (photos && card.images.size > 1) {
                PhotoDots(card.images.size, gallery.currentPage, Modifier.align(Alignment.CenterHorizontally).padding(top = 8.dp))
            }
        }
        // Seek bar: only while paused, on its own layer in the gap above the tab bar, so showing it
        // or dragging it never moves the caption and card.
        if (active && visible && !photos) {
            val showSeek = viewModel.userPaused || scrubbing
            val seekAlpha by animateFloatAsState(if (showSeek) 1f else 0f, tween(180), label = "seek")
            if (seekAlpha > 0.01f) {
                Box(
                    Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding()
                        .padding(bottom = FEED_SEEK_BOTTOM, start = 12.dp, end = 12.dp)
                        .graphicsLayer { alpha = seekAlpha },
                ) {
                    Scrubber(viewModel.player.player, onScrubbing = { scrubbing = it })
                }
            }
        }
    }
}

/**
 * Seller line and title, quiet over the video.
 */
@Composable
private fun ClipInfo(card: ListingCard, onShop: () -> Unit, onTag: (String) -> Unit, modifier: Modifier = Modifier) {
    Column(modifier, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        if (card.sponsored) {
            Text(
                "Sponsored",
                color = Color.White,
                style = MaterialTheme.typography.labelSmall,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(Color.White.copy(alpha = 0.22f)).padding(horizontal = 7.dp, vertical = 2.dp),
            )
        }
        Row(
            Modifier.clip(CircleShape).clickable(onClick = onShop).padding(vertical = 2.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Text("@${card.seller.handle}", color = Color.White, style = MaterialTheme.typography.titleSmall.merge(OverlayText), maxLines = 1)
            if (card.seller.verified) VerifiedBadge(size = 15.dp)
            val where = card.distanceKm?.let { "· $it km" } ?: card.city?.let { "· $it" }
            if (where != null) Text(where, color = Color.White.copy(alpha = 0.72f), style = MaterialTheme.typography.bodySmall.merge(OverlayText), maxLines = 1)
        }
        Text(
            card.title,
            color = Color.White.copy(alpha = 0.94f),
            style = MaterialTheme.typography.bodyMedium.merge(OverlayText),
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        if (card.hashtags.isNotEmpty()) {
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                card.hashtags.take(4).forEach { tag ->
                    Text(
                        "#$tag",
                        color = Color.White,
                        style = MaterialTheme.typography.labelLarge.merge(OverlayText),
                        fontWeight = FontWeight.SemiBold,
                        maxLines = 1,
                        modifier = Modifier.clip(RoundedCornerShape(6.dp)).clickable(onClickLabel = "See #$tag") { onTag(tag) },
                    )
                }
            }
        }
    }
}

/** The product card: price, what protection covers, Buy. Tapping the card opens the details sheet. */
@Composable
private fun ProductCard(card: ListingCard, onOpen: () -> Unit, onBuy: () -> Unit, modifier: Modifier = Modifier) {
    Row(
        modifier
            .fillMaxWidth()
            .glass(RoundedCornerShape(20.dp))
            .expressiveClickable(onClick = onOpen)
            .padding(start = 14.dp, end = 6.dp, top = 7.dp, bottom = 7.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(formatNpr(card.nowPaisa), color = Color.White, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold, maxLines = 1)
                Icon(Icons.Rounded.KeyboardArrowUp, contentDescription = "Details", tint = Color.White.copy(alpha = 0.7f), modifier = Modifier.size(18.dp))
                WasPrice(card.pricePaisa, card.salePricePaisa, Modifier.padding(start = 4.dp), ink = Color.White.copy(alpha = 0.7f))
            }
            if (card.onDeal) {
                saleEndsLabel(card.saleEndsAt)?.let { Text("Deal · $it", color = SaleRed, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold) }
            } else {
                card.offers.firstOrNull()?.let { o ->
                    Text("Code ${o.code} · ${o.label.substringBefore(" on ")}", color = Color.White, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, maxLines = 1)
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(Icons.Rounded.VerifiedUser, null, Modifier.size(12.dp), tint = PikzuTokens.Protected)
                Text(
                    "Protected · ${formatNpr(card.totalFromPaisa)} delivered",
                    color = Color.White.copy(alpha = 0.78f),
                    style = MaterialTheme.typography.labelSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
        val buyable = card.status == "active" || card.pendingOrderId != null
        Box(
            Modifier
                .height(38.dp)
                .clip(CircleShape)
                .background(if (buyable) Pikzu.colors.marigold else Color.White.copy(alpha = 0.16f))
                .then(if (buyable) Modifier.expressiveClickable(onClick = onBuy) else Modifier)
                .padding(horizontal = 18.dp),
            contentAlignment = Alignment.Center,
        ) {
            Text(
                when {
                    card.pendingOrderId != null -> "Finish"
                    else -> when (card.status) {
                    "active" -> "Buy"
                    "reserved" -> "Reserved"
                    else -> "Sold"
                    }
                },
                color = if (buyable) Pikzu.colors.onMarigold else Color.White,
                style = MaterialTheme.typography.labelLarge,
                fontWeight = FontWeight.Bold,
            )
        }
    }
}

/** Slim right rail: shop, save, ask, share, sound. Plain icons with shadows, no bubbles. */
@Composable
private fun ActionRail(
    card: ListingCard,
    viewModel: FeedViewModel,
    onShop: () -> Unit,
    onMessage: () -> Unit,
    onShare: () -> Unit,
    onSignIn: () -> Unit,
    onMore: () -> Unit,
    modifier: Modifier = Modifier,
) {
    Column(modifier.width(52.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        // Avatar with TikTok's small follow badge hanging off its bottom edge.
        Box(Modifier.padding(bottom = 10.dp), contentAlignment = Alignment.BottomCenter) {
            Box(Modifier.clip(CircleShape).clickable(onClickLabel = "Open shop", onClick = onShop).padding(2.dp)) {
                Avatar(card.seller.displayName, size = 44.dp, ring = true, imageUrl = cldSized(card.seller.avatarUrl, 128))
            }
            val canFollow = !card.seller.following && !card.seller.mine
            val badge by animateFloatAsState(if (canFollow) 1f else 0f, spring(dampingRatio = 0.5f, stiffness = 500f), label = "follow")
            if (badge > 0.01f) {
                Box(
                    Modifier.offset(y = 10.dp).size(22.dp).graphicsLayer { scaleX = badge; scaleY = badge; alpha = badge }
                        .clip(CircleShape).background(PikzuTokens.Danger)
                        .clickable(onClickLabel = "Follow @${card.seller.handle}") { viewModel.follow(card, onSignIn) },
                    contentAlignment = Alignment.Center,
                ) { Icon(Icons.Rounded.Add, contentDescription = "Follow", tint = Color.White, modifier = Modifier.size(16.dp)) }
            }
        }
        Column(horizontalAlignment = Alignment.CenterHorizontally) {
            SaveButton(card.saved, { viewModel.toggleSave(card, onSignIn) }, Modifier.size(44.dp), onDark = true)
            RailLabel(compactCount(card.saveCount))
        }
        RailButton(Icons.Rounded.ChatBubble, "Ask", "Message seller", onMessage)
        RailButton(Icons.Rounded.Reply, "Share", "Share item", onShare, mirror = true)
        RailButton(Icons.Rounded.MoreHoriz, label = null, description = "More options", onClick = onMore)
        if (card.hasClip()) {
            RailButton(
                if (viewModel.muted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                label = null,
                description = if (viewModel.muted) "Unmute" else "Mute",
                onClick = viewModel::toggleMute,
            )
        }
    }
}

@Composable
private fun RailButton(icon: ImageVector, label: String?, description: String, onClick: () -> Unit, mirror: Boolean = false) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        IconButton(onClick = onClick, modifier = Modifier.size(44.dp)) {
            Icon(icon, contentDescription = description, tint = Color.White, modifier = Modifier.size(28.dp).graphicsLayer { if (mirror) scaleX = -1f })
        }
        if (label != null) RailLabel(label)
    }
}

@Composable
private fun RailLabel(text: String) {
    Text(text, color = Color.White, style = MaterialTheme.typography.labelSmall.merge(OverlayText))
}

/**
 * Clips to drop after "not interested": the chosen one, plus (for a shop or category) every later
 * clip that matches. Earlier pages stay, so the pager's current index keeps pointing at "next".
 */
fun <T> clipsToHide(
    items: List<T>,
    from: Int,
    targetId: String,
    reason: String,
    seller: (T) -> String,
    category: (T) -> String,
    id: (T) -> String,
): Set<String> {
    val target = items.firstOrNull { id(it) == targetId } ?: return emptySet()
    val upcoming = items.drop(from.coerceAtLeast(0))
    return when (reason) {
        "seller" -> upcoming.filter { seller(it) == seller(target) }
        "category" -> upcoming.filter { category(it) == category(target) }
        else -> listOf(target)
    }.mapTo(HashSet(), id)
}

/** Feedback that tunes For You: hide this clip, this shop, or this kind of item (7 days). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun NotInterestedSheet(card: ListingCard, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 12.dp)) {
            Text(
                "Tune your feed",
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp),
            )
            NiRow(Icons.Rounded.VisibilityOff, "Not interested", "Hide this item") { onPick("item") }
            NiRow(Icons.Rounded.Storefront, "Hide @${card.seller.handle}", "No clips from this shop for a week") { onPick("seller") }
            NiRow(Icons.Rounded.Category, "Fewer like this", "Show less from this category") { onPick("category") }
        }
    }
}

@Composable
private fun NiRow(icon: ImageVector, title: String, body: String, onClick: () -> Unit) {
    ListItem(
        headlineContent = { Text(title) },
        supportingContent = { Text(body) },
        leadingContent = { Icon(icon, null) },
        modifier = Modifier.clickable(onClick = onClick).padding(horizontal = 8.dp),
        colors = ListItemDefaults.colors(containerColor = Color.Transparent),
    )
}

/** True when the listing has a playable clip; otherwise the feed shows its photos. */
internal fun ListingCard.hasClip(): Boolean = media?.let { it.r1080 ?: it.r720 ?: it.r480 } != null

/** Instagram/TikTok-style photo dots; the current one is wider. */
@Composable
private fun PhotoDots(count: Int, current: Int, modifier: Modifier = Modifier) {
    Row(modifier, horizontalArrangement = Arrangement.spacedBy(5.dp), verticalAlignment = Alignment.CenterVertically) {
        repeat(count) { i ->
            val selected = i == current
            val width by animateDpAsState(if (selected) 16.dp else 6.dp, spring(stiffness = Spring.StiffnessMediumLow), label = "dot")
            Box(
                Modifier.height(6.dp).width(width).clip(CircleShape)
                    .background(if (selected) Color.White else Color.White.copy(alpha = 0.45f)),
            )
        }
    }
}

/** The feed after following (or unfollowing) a shop: every card from that seller reflects it. */
fun withFollowing(items: List<ListingCard>, sellerId: String, following: Boolean): List<ListingCard> =
    items.map { if (it.seller.id == sellerId) it.copy(seller = it.seller.copy(following = following)) else it }

/** Bottom of the caption + card block above the screen bottom: just clear of the floating tab bar. */
private val FEED_OVERLAY_BOTTOM = 78.dp

/** The seek bar sits in the gap between the card and the tab bar. */
private val FEED_SEEK_BOTTOM = 62.dp

/** Long-press (or more) menu for a clip: playback speed, clear display, save, share, not interested. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ClipMenuSheet(
    card: ListingCard,
    speed: Float,
    onSpeed: (Float) -> Unit,
    onClearDisplay: () -> Unit,
    onSave: () -> Unit,
    onShare: () -> Unit,
    onDismiss: () -> Unit,
    onNotInterested: (String) -> Unit,
) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 12.dp)) {
            if (card.hasClip()) {
                Text("Playback speed", style = MaterialTheme.typography.titleSmall, modifier = Modifier.padding(horizontal = 24.dp, vertical = 4.dp))
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp)) {
                    val options = listOf(0.5f, 1f, 1.5f, 2f)
                    options.forEachIndexed { i, s ->
                        SegmentedButton(
                            selected = speed == s,
                            onClick = { onSpeed(s) },
                            shape = SegmentedButtonDefaults.itemShape(i, options.size),
                            label = { Text(if (s == 1f) "Normal" else "${s.toString().removeSuffix(".0")}×") },
                        )
                    }
                }
                Spacer(Modifier.height(8.dp))
            }
            NiRow(Icons.Rounded.Fullscreen, "Clear display", "Just the video. Tap to bring everything back", onClearDisplay)
            NiRow(
                if (card.saved) Icons.Rounded.Favorite else Icons.Rounded.FavoriteBorder,
                if (card.saved) "Remove from saved" else "Save",
                if (card.saved) "Take it off your saved list" else "Keep it on your saved list",
                onSave,
            )
            NiRow(Icons.Rounded.Share, "Share", "Send it to a chat or another app", onShare)
            HorizontalDivider(Modifier.padding(vertical = 6.dp, horizontal = 20.dp))
            NiRow(Icons.Rounded.VisibilityOff, "Not interested", "Hide this item") { onNotInterested("item") }
            NiRow(Icons.Rounded.Storefront, "Hide @${card.seller.handle}", "No clips from this shop for a week") { onNotInterested("seller") }
            NiRow(Icons.Rounded.Category, "Fewer like this", "Show less from this category") { onNotInterested("category") }
        }
    }
}


