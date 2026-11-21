package com.pikzu.feature.discover

import com.pikzu.core.designsystem.compactCount
import androidx.compose.foundation.border
import androidx.compose.ui.text.font.FontWeight
import com.pikzu.core.designsystem.PikzuRefreshBox
import com.pikzu.core.designsystem.saleEndsLabel
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.ui.layout.ContentScale
import com.pikzu.core.network.cldSized
import coil3.compose.AsyncImage
import androidx.compose.ui.graphics.Brush
import kotlinx.coroutines.delay
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.pager.HorizontalPager
import com.pikzu.core.network.Banner
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.graphics.shapes.RoundedPolygon
import androidx.compose.foundation.layout.offset
import androidx.compose.material3.SuggestionChip
import com.pikzu.core.designsystem.percentOff
import com.pikzu.core.designsystem.MutedText
import androidx.compose.ui.text.style.TextAlign
import kotlinx.coroutines.flow.distinctUntilChanged
import androidx.compose.runtime.snapshotFlow
import androidx.compose.runtime.LaunchedEffect
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.compose.foundation.lazy.staggeredgrid.rememberLazyStaggeredGridState
import androidx.compose.foundation.layout.heightIn
import androidx.compose.ui.unit.sp
import androidx.compose.foundation.text.TextAutoSize
import com.pikzu.core.network.thumbUrl
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.staggeredgrid.LazyStaggeredGridScope
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.layout
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.FloatingNavClearance
import com.pikzu.core.designsystem.ListingTile
import com.pikzu.core.designsystem.ListingTileSkeleton
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuTokens
import com.pikzu.core.designsystem.SearchPill
import com.pikzu.core.designsystem.SectionHeader
import com.pikzu.core.designsystem.categoryIcon
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.network.Category
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.resolveMediaUrl
import org.koin.compose.viewmodel.koinViewModel

private val CATEGORY_TINTS = listOf(PikzuTokens.PrismPink, PikzuTokens.PrismSky, PikzuTokens.Accent, PikzuTokens.PrismLilac)

/** Pinterest rhythm: a stable mix of tall and square tiles, chosen per listing (not per position). */
private val RATIOS = floatArrayOf(3f / 4f, 4f / 5f, 2f / 3f, 1f, 3f / 4f, 5f / 6f)

internal fun tileRatio(id: String): Float = RATIOS[(id.hashCode() and Int.MAX_VALUE) % RATIOS.size]

/** Shared listing card: poster, price, title and seller line. */
@Composable
internal fun CardTile(
    card: ListingCard,
    section: String,
    onOpen: OpenListing,
    onSave: ((ListingCard) -> Unit)?,
    modifier: Modifier = Modifier,
    aspectRatio: Float = 3f / 4f,
) {
    val sharedKey = "$section/${card.id}"
    ListingTile(
        title = card.title,
        price = formatNpr(card.nowPaisa) + (percentOff(card.pricePaisa, card.salePricePaisa)?.let { "  -$it%" } ?: ""),
        imageUrl = card.thumbUrl(480),
        onClick = {
            ListingPeek.put(card)
            onOpen(card.id, sharedKey)
        },
        modifier = modifier,
        subtitle = listOfNotNull("@${card.seller.handle}", card.city).joinToString(" · "),
        status = card.status,
        saved = if (onSave != null) card.saved else null,
        onSave = { onSave?.invoke(card) },
        sharedKey = sharedKey,
        aspectRatio = aspectRatio,
        badge = if (card.onDeal) saleEndsLabel(card.saleEndsAt)?.removePrefix("Ends in ")?.let { "Deal · $it" } else card.distanceKm?.let { "$it km" },
        // Play counts appear only on the shop profile grid (like a creator's profile), nowhere else.
        views = if (section == "shop") card.views else null,
    )
}

/** Lets a horizontal rail run edge to edge through the grid's side padding. */
private fun Modifier.bleed(gutter: Dp): Modifier = layout { measurable, constraints ->
    val extra = (gutter * 2).roundToPx()
    val placeable = measurable.measure(constraints.copy(minWidth = constraints.maxWidth + extra, maxWidth = constraints.maxWidth + extra))
    layout(constraints.maxWidth, placeable.height) { placeable.place(-extra / 2, 0) }
}

private fun LazyStaggeredGridScope.fullLine(key: String, content: @Composable () -> Unit) =
    item(key = key, span = StaggeredGridItemSpan.FullLine, contentType = key) { content() }

/**
 * Explore: a bento of ways in (categories, nearby on a map), a rail of budget picks, then fresh
 * drops as a Pinterest-style staggered grid. Pull down to refresh.
 */
@Composable
fun ExploreScreen(
    onSearch: (category: String?) -> Unit,
    onOpenListing: OpenListing,
    onNotifications: () -> Unit,
    onFilters: () -> Unit,
    onNearby: () -> Unit,
    onSignIn: () -> Unit,
    /** A free-text query, e.g. "#thrift" from a trending tag. */
    onQuery: (String) -> Unit = {},
    /** A banner's link: "#tag", "category:<slug>", "@handle" or an https URL. */
    onLink: (String) -> Unit = {},
    /** Bumped when Explore is tapped while already open: refresh with the indicator. */
    refreshSignal: Int = 0,
    viewModel: ExploreViewModel = koinViewModel(),
) {
    val state = viewModel.state
    val grid = rememberLazyStaggeredGridState()
    // Prefetch the next page while ~8 tiles are still below the fold, so scrolling never waits.
    LaunchedEffect(grid) {
        snapshotFlow { grid.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }
            .distinctUntilChanged()
            .collect { last -> if (last >= grid.layoutInfo.totalItemsCount - 8) viewModel.loadMore() }
    }
    PikzuRefreshBox(refreshSignal = refreshSignal, 
        isRefreshing = state.refreshing,
        onRefresh = { viewModel.load(pull = true) },
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
    ) {
        LazyVerticalStaggeredGrid(
            columns = StaggeredGridCells.Fixed(2),
            state = grid,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = FloatingNavClearance + 8.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalItemSpacing = 20.dp,
        ) {
            fullLine("header") {
                PageHeader("Explore", Modifier.padding(start = 4.dp), subtitle = "Every item filmed by its seller") {
                    IconButton(onClick = onNotifications) {
                        BadgedBox(badge = { if (state.unread > 0) Badge { Text(state.unread.coerceAtMost(99).toString()) } }) {
                            Icon(Icons.Rounded.Notifications, contentDescription = "Notifications")
                        }
                    }
                }
            }
            fullLine("search") {
                SearchPill("Search items or shops", onClick = { onSearch(null) }) {
                    Box(
                        Modifier.size(42.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary).clickable(onClickLabel = "Filters", onClick = onFilters),
                        contentAlignment = Alignment.Center,
                    ) { Icon(Icons.Rounded.Tune, contentDescription = "Filters", tint = MaterialTheme.colorScheme.onPrimary, modifier = Modifier.size(20.dp)) }
                }
            }
            if (state.error != null) fullLine("error") { ErrorText(state.error) }
            if (state.banners.isNotEmpty()) {
                fullLine("banners") {
                    BannerCarousel(state.banners) { b ->
                        viewModel.bannerClicked(b)
                        onLink(b.linkUrl)
                    }
                }
            }
            fullLine("categories") { CategoryShowcase(state.categories, onCategory = { onSearch(it) }, onNearby = onNearby) }

            if (state.tags.isNotEmpty()) {
                fullLine("tags") {
                    LazyRow(Modifier.bleed(16.dp), contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        items(state.tags, key = { "t-" + it.tag }) { t ->
                            SuggestionChip(onClick = { onQuery("#${t.tag}") }, label = { Text("#${t.tag}") }, shape = CircleShape)
                        }
                    }
                }
            }

            if (state.deals.isNotEmpty()) {
                fullLine("deals") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SectionHeader("Deals ending soon", Modifier.padding(start = 4.dp))
                        LazyRow(Modifier.bleed(16.dp), contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(state.deals, key = { "d-" + it.id }) { card ->
                                CardTile(card, "deals-soon", onOpenListing, { viewModel.toggleSave(it, onSignIn) }, Modifier.width(148.dp), aspectRatio = 4f / 5f)
                            }
                        }
                    }
                }
            }

            if (state.forYou.isNotEmpty()) {
                fullLine("for-you") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SectionHeader("Picked for you", Modifier.padding(start = 4.dp))
                        LazyRow(Modifier.bleed(16.dp), contentPadding = PaddingValues(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            items(state.forYou, key = { "y-" + it.id }) { card ->
                                CardTile(card, "foryou", onOpenListing, { viewModel.toggleSave(it, onSignIn) }, Modifier.width(148.dp), aspectRatio = 4f / 5f)
                            }
                        }
                    }
                }
            }

            if (state.budget.isNotEmpty()) {
                fullLine("budget") {
                    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        SectionHeader("Under Rs 2,000", Modifier.padding(start = 4.dp), action = "See all", onAction = { onSearch(null) })
                        LazyRow(
                            Modifier.bleed(16.dp),
                            contentPadding = PaddingValues(horizontal = 16.dp),
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            items(state.budget, key = { "b-" + it.id }) { card ->
                                CardTile(card, "deals", onOpenListing, { viewModel.toggleSave(it, onSignIn) }, Modifier.width(148.dp), aspectRatio = 4f / 5f)
                            }
                        }
                    }
                }
            }

            fullLine("fresh-title") { SectionHeader("Fresh drops", Modifier.padding(start = 4.dp)) }
            when {
                state.loading -> items(6, key = { "sk-$it" }) { ListingTileSkeleton() }
                state.fresh.isEmpty() -> fullLine("empty") {
                    EmptyState(Icons.Rounded.Inventory2, "Nothing listed yet", "Be the first: tap + and film something you want to sell.")
                }
                else -> {
                    items(state.fresh, key = { "f-" + it.id }, contentType = { "card" }) { card ->
                        CardTile(card, "fresh", onOpenListing, { viewModel.toggleSave(it, onSignIn) }, Modifier.animateItem(), aspectRatio = tileRatio(card.id))
                    }
                    // Skeleton tiles in the grid's own rhythm while the next page loads.
                    if (state.loadingMore) items(4, key = { "more-$it" }, contentType = { "skeleton" }) { ListingTileSkeleton() }
                    if (!hasMore(state.fresh.size, state.freshTotal) && state.fresh.size > 8) {
                        fullLine("end") { MutedText("You're all caught up", Modifier.fillMaxWidth().padding(vertical = 12.dp), textAlign = TextAlign.Center) }
                    }
                }
            }
        }
    }
}

/**
 * Every category, as a sideways run of expressive tiles: tall and short tiles alternate (one tall,
 * then two stacked), each with a bold shape rising from its bottom-right corner, half out of frame,
 * carrying the category icon. "Near you" leads.
 */
@Composable
private fun CategoryShowcase(categories: List<Category>, onCategory: (String) -> Unit, onNearby: () -> Unit) {
    data class Tile(val key: String, val title: String, val note: String, val icon: ImageVector, val tint: Color, val covers: List<String>, val onClick: () -> Unit)
    val tiles = listOf(Tile("near", "Near you", "Items on a map", Icons.Rounded.Map, CATEGORY_TINTS[3], emptyList(), onNearby)) +
        categories.mapIndexed { i, c ->
            val note = when (c.liveCount) {
                0 -> "Be the first to sell"
                1 -> "1 item"
                else -> "${compactCount(c.liveCount)} items"
            }
            Tile(c.slug, c.name.en, note, categoryIcon(c.slug), CATEGORY_TINTS[i % CATEGORY_TINTS.size], c.covers) { onCategory(c.slug) }
        }
    // Two equal rows: every tile the same size, so names and counts always fit and line up.
    val columns = tiles.chunked(2)
    LazyRow(
        Modifier.bleed(16.dp).height(310.dp),
        contentPadding = PaddingValues(horizontal = 16.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        items(columns, key = { col -> col.joinToString { it.key } }) { col ->
            Column(Modifier.width(168.dp).fillMaxHeight(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                col.forEachIndexed { n, t ->
                    ShapeTile(
                        t.title,
                        t.note,
                        t.icon,
                        t.tint,
                        t.covers,
                        big = false,
                        shape = SHOWCASE_SHAPES[(columns.indexOf(col) + n) % SHOWCASE_SHAPES.size],
                        modifier = Modifier.fillMaxWidth().weight(1f),
                        onClick = t.onClick,
                    )
                }
            }
        }
    }
}

private val SHOWCASE_SHAPES = listOf(MaterialShapes.Cookie9Sided, MaterialShapes.Clover4Leaf, MaterialShapes.Sunny, MaterialShapes.Flower, MaterialShapes.SoftBurst)

@Composable
private fun ShapeTile(
    title: String,
    note: String,
    icon: ImageVector,
    tint: Color,
    covers: List<String>,
    big: Boolean,
    shape: RoundedPolygon,
    modifier: Modifier,
    onClick: () -> Unit,
) {
    val dark = Pikzu.colors.isDark
    Column(
        modifier
            .clip(RoundedCornerShape(26.dp))
            .background(
                if (dark) Brush.linearGradient(listOf(tint.copy(alpha = 0.22f), MaterialTheme.colorScheme.surfaceContainerHigh))
                else Brush.linearGradient(listOf(tint.copy(alpha = 0.45f), tint.copy(alpha = 0.2f))),
            )
            .expressiveClickable(onClick = onClick)
            .padding(14.dp),
    ) {
        Row(verticalAlignment = Alignment.Top) {
            // The expressive shape, whole, with the icon dead centre.
            Box(Modifier.size(if (big) 76.dp else 56.dp).clip(shape.toShape()).background(tint), contentAlignment = Alignment.Center) {
                Icon(icon, null, Modifier.size(if (big) 40.dp else 30.dp), tint = PikzuTokens.Ink)
            }
            Spacer(Modifier.weight(1f))
            // What's inside: recent items as overlapping round thumbnails.
            if (covers.isNotEmpty()) {
                val size = if (big) 30.dp else 24.dp
                Row(horizontalArrangement = Arrangement.spacedBy(-(size * 0.3f))) {
                    covers.take(if (big) 3 else 2).forEach { url ->
                        AsyncImage(
                            cldSized(url, 96),
                            contentDescription = null,
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(size).clip(CircleShape)
                                .border(2.dp, MaterialTheme.colorScheme.surfaceContainerHigh, CircleShape)
                                .background(MaterialTheme.colorScheme.surfaceContainerHighest),
                        )
                    }
                }
            }
        }
        Spacer(Modifier.weight(1f))
        Text(
            title,
            style = if (big) MaterialTheme.typography.titleLarge else MaterialTheme.typography.titleSmall,
            fontWeight = FontWeight.SemiBold,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        Text(note, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
    }
}

/** Sponsor and promo banners: a wide, auto-advancing carousel with page dots. */
@Composable
private fun BannerCarousel(banners: List<Banner>, onOpen: (Banner) -> Unit) {
    val pager = rememberPagerState(pageCount = { banners.size })
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LaunchedEffect(pager, banners.size) {
        if (banners.size < 2) return@LaunchedEffect
        // Only while Explore is on screen (it stays composed behind other tabs).
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                delay(5_000)
                if (!pager.isScrollInProgress) pager.animateScrollToPage((pager.currentPage + 1) % banners.size)
            }
        }
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
        HorizontalPager(pager, pageSpacing = 10.dp, modifier = Modifier.fillMaxWidth()) { page ->
            val b = banners[page]
            Box(
                Modifier.fillMaxWidth().aspectRatio(16f / 7f).clip(RoundedCornerShape(24.dp))
                    .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                    .expressiveClickable { onOpen(b) },
            ) {
                AsyncImage(cldSized(b.imageUrl, 1080), b.title, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                Box(Modifier.fillMaxSize().background(Brush.verticalGradient(listOf(Color.Transparent, Color.Black.copy(alpha = 0.55f)))))
                // Compact copy: the artwork carries the message; the caption just labels it.
                Column(Modifier.align(Alignment.BottomStart).padding(horizontal = 14.dp, vertical = 12.dp)) {
                    Text(
                        b.title,
                        color = Color.White,
                        style = MaterialTheme.typography.titleSmall.copy(fontWeight = FontWeight.SemiBold),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        if (b.sponsor != null) "Sponsored · ${b.sponsor}" else "Promoted",
                        color = Color.White.copy(alpha = 0.75f),
                        style = MaterialTheme.typography.labelSmall,
                        maxLines = 1,
                    )
                }
            }
        }
        if (banners.size > 1) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                repeat(banners.size) { i ->
                    val on = i == pager.currentPage
                    Box(
                        Modifier.height(6.dp).width(if (on) 18.dp else 6.dp).clip(CircleShape)
                            .background(if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant),
                    )
                }
            }
        }
    }
}

