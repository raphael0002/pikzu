package com.pikzu.feature.discover

import com.pikzu.core.designsystem.ListingPageSkeleton
import com.pikzu.core.designsystem.compactCount
import androidx.compose.material.icons.rounded.Share
import com.pikzu.core.network.shareLink
import com.pikzu.core.designsystem.ShareContent
import com.pikzu.core.designsystem.ShareSheet
import com.pikzu.core.network.thumbUrl
import androidx.compose.foundation.layout.width
import com.pikzu.core.designsystem.ListingTile
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.material3.AlertDialog
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.ContentCopy
import androidx.compose.material.icons.rounded.LocalOffer
import android.widget.Toast
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.platform.LocalClipboardManager
import com.pikzu.core.network.Offer
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Slider
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.ui.input.pointer.pointerInput
import kotlinx.coroutines.delay
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.Animatable
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.Dialog
import com.pikzu.core.designsystem.SaleRed
import com.pikzu.core.designsystem.saleEndsLabel
import com.pikzu.core.designsystem.WasPrice
import com.pikzu.core.designsystem.BackButton
import androidx.compose.foundation.clickable
import com.pikzu.core.designsystem.PhotoViewer
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.layout.BoxWithConstraints
import com.pikzu.core.maps.zoomToFit
import com.pikzu.core.maps.pickupRadiusM
import androidx.compose.material3.SuggestionChipDefaults
import androidx.compose.material3.SuggestionChip
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import com.pikzu.core.designsystem.PhotoGallery
import com.pikzu.core.network.cldSized
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.material3.TextButton
import android.net.Uri
import android.content.Intent
import com.pikzu.core.maps.PikzuMap
import com.pikzu.core.maps.GeoPoint
import androidx.annotation.OptIn
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.automirrored.rounded.VolumeOff
import androidx.compose.material.icons.automirrored.rounded.VolumeUp
import androidx.compose.material.icons.rounded.Handshake
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.derivedStateOf
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.ui.compose.ContentFrame
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.Avatar
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.IconTile
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.SaveButton
import com.pikzu.core.designsystem.StatusBadge
import com.pikzu.core.designsystem.sharedContainer
import com.pikzu.core.designsystem.TrustChip
import com.pikzu.core.designsystem.VerifiedBadge
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.designsystem.glass
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.resolveMediaUrl
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** Opens a listing; [sharedKey] names the tile it grows out of (container transform), if any. */
typealias OpenListing = (id: String, sharedKey: String?) -> Unit

/**
 * Cards the user just tapped, so the listing page can render immediately (and morph out of the
 * tile with real content) while the fresh copy loads.
 */
object ListingPeek {
    private val cards = object : LinkedHashMap<String, ListingCard>(16, 0.75f, true) {
        override fun removeEldestEntry(eldest: MutableMap.MutableEntry<String, ListingCard>?) = size > 32
    }

    @Synchronized fun put(card: ListingCard) {
        cards[card.id] = card
    }

    @Synchronized fun get(id: String): ListingCard? = cards[id]
}

private fun sellerBadge(badge: String) = when (badge) {
    "top_seller" -> "Top seller"
    "trusted" -> "Trusted seller"
    else -> "New seller"
}

@Composable
fun ListingScreen(
    listingId: String,
    sharedKey: String?,
    onBack: () -> Unit,
    onBuy: (String) -> Unit,
    onMessage: (String) -> Unit,
    onOffer: (ListingCard) -> Unit,
    onOpenShop: (String) -> Unit,
    onSignIn: () -> Unit,
    onTag: ((String) -> Unit)? = null,
    onEdit: (String) -> Unit = {},
    onOpenSimilar: (String) -> Unit = {},
    viewModel: ListingViewModel = koinViewModel(key = "listing-$listingId") { parametersOf(listingId) },
) {
    val card = viewModel.listing
    LaunchedEffect(listingId) { viewModel.loadSimilar() }
    Box(Modifier.fillMaxSize().sharedContainer(sharedKey, MaterialTheme.shapes.large).background(MaterialTheme.colorScheme.background)) {
    when {
        card != null -> ListingDetail(
            card, onBack, onBuy, onMessage, onOffer, onOpenShop,
            onSave = { viewModel.toggleSave(onSignIn) },
            onTag = onTag,
            onEdit = { onEdit(card.id) },
            onDelete = { viewModel.archive(onBack) },
            similar = viewModel.similar,
            onOpenSimilar = onOpenSimilar,
        )
        viewModel.error != null -> Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState())) {
            BackButton(onBack)
            EmptyState(Icons.Rounded.SearchOff, "This item isn't available", viewModel.error.orEmpty(), action = "Go back", onAction = onBack)
        }
        else -> ListingPageSkeleton()
    }
    }
}

@Composable
private fun ListingDetail(
    card: ListingCard,
    onBack: () -> Unit,
    onBuy: (String) -> Unit,
    onMessage: (String) -> Unit,
    onOffer: (ListingCard) -> Unit,
    onOpenShop: (String) -> Unit,
    onSave: () -> Unit,
    onTag: ((String) -> Unit)?,
    onEdit: () -> Unit = {},
    onDelete: () -> Unit = {},
    similar: List<ListingCard> = emptyList(),
    onOpenSimilar: (String) -> Unit = {},
) {
    Box(Modifier.fillMaxSize()) {
        val scroll = rememberScrollState()
        val density = LocalDensity.current
        // 0 over the clip → 1 once it has scrolled away: drives the solid top bar.
        val solid by remember { derivedStateOf { (scroll.value / with(density) { 360.dp.toPx() }).coerceIn(0f, 1f) } }
        Column(Modifier.fillMaxSize().verticalScroll(scroll).padding(bottom = 120.dp)) {
            Box(Modifier.fillMaxWidth().aspectRatio(4f / 5f).background(Color.Black)) {
                if (card.media?.let { it.r1080 ?: it.r720 ?: it.r480 } != null) ClipView(card) else PhotoHero(card)
            }
            Surface(
                color = MaterialTheme.colorScheme.background,
                shape = RoundedCornerShape(topStart = 32.dp, topEnd = 32.dp),
                modifier = Modifier.offset(y = (-28).dp),
            ) {
                Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                    // Photo-only listings already show their photos as the hero above.
                    ListingInfo(card, onOpenShop, onTag, showGallery = card.media != null)
                    if (similar.isNotEmpty()) {
                        Text("More like this", style = MaterialTheme.typography.titleMedium)
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            items(similar, key = { it.id }) { c ->
                                ListingTile(
                                    title = c.title,
                                    price = formatNpr(c.nowPaisa),
                                    imageUrl = c.thumbUrl(360),
                                    onClick = { onOpenSimilar(c.id) },
                                    modifier = Modifier.width(132.dp),
                                    aspectRatio = 4f / 5f,
                                )
                            }
                        }
                    }
                }
            }
        }

        // Glass controls over the clip that settle into a solid bar (with the title) on scroll.
        val bar = MaterialTheme.colorScheme.background
        Row(
            Modifier.fillMaxWidth().background(bar.copy(alpha = solid)).statusBarsPadding().padding(12.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            BackButton(onBack, onMedia = true)
            Text(
                card.title,
                style = MaterialTheme.typography.titleMedium,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.weight(1f).padding(end = 12.dp).graphicsLayer { alpha = solid },
            )
            var sharing by remember { mutableStateOf(false) }
            IconButton(onClick = { sharing = true }, modifier = Modifier.padding(end = 8.dp).size(48.dp).glass()) {
                Icon(Icons.Rounded.Share, "Share", tint = Color.White)
            }
            SaveButton(card.saved, onSave, Modifier.size(48.dp).glass(), onDark = true)
            if (sharing) {
                ShareSheet(
                    ShareContent(card.title, formatNpr(card.nowPaisa), card.shareLink(), card.thumbUrl(320)),
                    onDismiss = { sharing = false },
                )
            }
        }

        // Sticky action bar: ask, then the one loud action.
        Surface(
            color = MaterialTheme.colorScheme.surfaceContainerLowest,
            shadowElevation = 12.dp,
            shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
            modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth(),
        ) {
            if (card.seller.mine) {
                OwnerActions(card, onEdit, onDelete, Modifier.navigationBarsPadding().padding(horizontal = 20.dp, vertical = 14.dp))
            } else {
                ListingActions(
                    card,
                    onBuy = { onBuy(card.id) },
                    onMessage = { onMessage(card.id) },
                    onOffer = { onOffer(card) },
                    modifier = Modifier.navigationBarsPadding().padding(horizontal = 20.dp, vertical = 14.dp),
                )
            }
        }
    }
}

/** Title, seller, proof, all-in price, specs, description, protection: the listing sheet and page body. */
@Composable
internal fun ListingInfo(card: ListingCard, onOpenShop: (String) -> Unit, onTag: ((String) -> Unit)? = null, showGallery: Boolean = true) {
    Row(verticalAlignment = Alignment.Top) {
        Text(card.title, style = MaterialTheme.typography.headlineSmall, modifier = Modifier.weight(1f))
        StatusBadge(card.status, Modifier.padding(start = 12.dp, top = 4.dp))
    }
    if (card.images.isNotEmpty() && showGallery) {
        PhotoGallery(card.images, thumb = { cldSized(it, 360) }, full = { cldSized(it, 1440) })
    }
    SellerRow(card) { onOpenShop(card.seller.handle) }
    PriceCard(card)
    card.area?.let { PickupArea(card, GeoPoint(it.lat, it.lng)) }
    val tiles = specTiles(card.specs)
    if (tiles.isNotEmpty()) {
        Text("Details", style = MaterialTheme.typography.titleMedium)
        // Rows of three equal columns; a short last row keeps the same tile width, and every tile in
        // a row is as tall as its tallest neighbour.
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            tiles.chunked(3).forEach { row ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { (label, value) -> SpecTile(label, value, Modifier.weight(1f).fillMaxHeight()) }
                    repeat(3 - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
    if (card.description.isNotBlank()) {
        Text("About this item", style = MaterialTheme.typography.titleMedium)
        Text(card.description, style = MaterialTheme.typography.bodyLarge)
    }
    if (card.offers.isNotEmpty()) OffersSection(card.offers)
    if (card.hashtags.isNotEmpty()) HashtagRow(card.hashtags, onTag)
    ProtectionCard()
}

@OptIn(UnstableApi::class)
@Composable
private fun ClipView(card: ListingCard) {
    val context = LocalContext.current
    val url = card.media?.let { it.r720 ?: it.r480 ?: it.r1080 }?.let(::resolveMediaUrl)
    val poster = card.media?.poster?.let(::resolveMediaUrl)
    var muted by remember { mutableStateOf(true) }
    var full by remember { mutableStateOf(false) }
    val player = remember(url) {
        ExoPlayer.Builder(context).build().apply {
            if (url != null) setMediaItem(MediaItem.fromUri(url))
            repeatMode = Player.REPEAT_MODE_ONE
            volume = 0f
            playWhenReady = true
            prepare()
        }
    }
    DisposableEffect(player) { onDispose { player.release() } }
    LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { player.pause() }
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { player.play() }

    // Tap the clip for full screen. The same player moves there (no reload); the hero shows the
    // poster meanwhile so the video surface hands over cleanly both ways.
    Box(Modifier.fillMaxSize().clickable(onClickLabel = "Play full screen") { full = true }) {
        if (full) {
            AsyncImage(poster, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
        } else {
            ContentFrame(
                player = player,
                modifier = Modifier.fillMaxSize(),
                contentScale = ContentScale.Crop,
                shutter = { AsyncImage(poster, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop) },
            )
        }
        Row(
            Modifier.align(Alignment.BottomStart).fillMaxWidth().padding(start = 16.dp, end = 12.dp, bottom = 40.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Spacer(Modifier.weight(1f))
            IconButton(
                onClick = {
                    muted = !muted
                    player.volume = if (muted) 0f else 1f
                },
                modifier = Modifier.size(44.dp).glass(),
            ) {
                Icon(
                    if (muted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                    contentDescription = if (muted) "Unmute" else "Mute",
                    tint = Color.White,
                )
            }
        }
    }
    if (full) {
        FullScreenClip(
            player,
            muted,
            onMute = {
                muted = !muted
                player.volume = if (muted) 0f else 1f
            },
            onClose = {
                full = false
                player.play()
            },
        )
    }
}

@Composable
private fun SellerRow(card: ListingCard, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).expressiveClickable(onClick = onClick)
            .background(MaterialTheme.colorScheme.surfaceContainerLowest).padding(12.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Avatar(card.seller.displayName, size = 48.dp, ring = true, imageUrl = cldSized(card.seller.avatarUrl, 160))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(card.seller.displayName, style = MaterialTheme.typography.titleSmall)
                if (card.seller.verified) VerifiedBadge(size = 16.dp)
            }
            MutedText(listOfNotNull("@${card.seller.handle}", sellerBadge(card.seller.badge), card.city).joinToString(" · "))
        }
        Text("Shop", style = MaterialTheme.typography.labelLarge, modifier = Modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh).padding(horizontal = 14.dp, vertical = 8.dp))
    }
}

@Composable
private fun PriceCard(card: ListingCard) {
    PikzuCard {
        Row(verticalAlignment = Alignment.Bottom) {
            Column(Modifier.weight(1f)) {
                Text(formatNpr(card.nowPaisa), style = MaterialTheme.typography.headlineLarge)
                WasPrice(card.pricePaisa, card.salePricePaisa)
            }
            TrustChip()
        }
        saleEndsLabel(card.saleEndsAt)?.let { Text(if (card.onDeal) "Deal · $it" else it, color = SaleRed, style = MaterialTheme.typography.labelLarge) }
        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
        PriceLine("Pikzu Protection", formatNpr(card.protectionFeePaisa))
        PriceLine("Delivery", "from ${formatNpr(card.deliveryFromPaisa)}")
        PriceLine("You pay", "from ${formatNpr(card.totalFromPaisa)}", bold = true)
    }
}

@Composable
private fun PriceLine(label: String, value: String, bold: Boolean = false) {
    Row {
        Text(label, style = if (bold) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f), color = if (bold) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
        Text(value, style = if (bold) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium)
    }
}

@Composable
private fun SpecTile(label: String, value: String, modifier: Modifier = Modifier) {
    Column(
        modifier.clip(MaterialTheme.shapes.medium).background(MaterialTheme.colorScheme.surfaceContainerLowest).padding(12.dp),
        verticalArrangement = Arrangement.spacedBy(2.dp),
    ) {
        Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1)
        Text(value, style = MaterialTheme.typography.titleSmall, maxLines = 2)
    }
}

/**
 * Where the item is picked up, as a ~1 km circle (the API rounds it; the exact point is private).
 * "Directions" hands the area to the phone's maps app.
 */
@Composable
private fun PickupArea(card: ListingCard, area: GeoPoint) {
    val context = LocalContext.current
    PikzuCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Column(Modifier.weight(1f)) {
                Text("Pickup area", style = MaterialTheme.typography.titleMedium)
                MutedText(listOfNotNull(card.city?.let { "Around $it" }, card.distanceKm?.let { "$it km from you" }).joinToString(" · ").ifEmpty { "Approximate area" })
            }
            TextButton(onClick = {
                val uri = Uri.parse("geo:${area.lat},${area.lng}?q=${area.lat},${area.lng}(${Uri.encode("Pickup area")})")
                runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, uri)) }
            }) { Text("Directions") }
        }
        val radius = pickupRadiusM(area.lat)
        BoxWithConstraints(Modifier.fillMaxWidth()) {
            PikzuMap(
                center = area,
                zoom = zoomToFit(radius, area.lat, minOf(maxWidth.value, 240f)),
                modifier = Modifier.fillMaxWidth().height(240.dp).clip(MaterialTheme.shapes.large),
                area = area,
                areaRadiusM = radius,
                interactive = false,
            )
        }
        MutedText("The seller is within about ${radius.toInt()} m of the centre of this circle. The exact spot stays private until you arrange pickup.")
    }
}

/** Case study: "build trust and transparency". Three short steps, not a policy page. */
@Composable
private fun ProtectionCard() {
    PikzuCard {
        Text("How Pikzu protects you", style = MaterialTheme.typography.titleMedium)
        Step(Icons.Rounded.Lock, "You pay Pikzu, not the seller", "We hold the money until you confirm the item.")
        Step(Icons.Rounded.LocalShipping, "What you see is what ships", "The video and photos show the real item. Not as shown? You get a refund.")
        Step(Icons.Rounded.Handshake, "Confirm or claim", "Not as shown? Record the unboxing and we refund you.")
    }
}

@Composable
private fun Step(icon: androidx.compose.ui.graphics.vector.ImageVector, title: String, body: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(12.dp), verticalAlignment = Alignment.CenterVertically) {
        IconTile(icon, container = Pikzu.colors.protectedMoney.copy(alpha = 0.12f), tint = Pikzu.colors.protectedMoney)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            MutedText(body)
        }
    }
    Spacer(Modifier.height(2.dp))
}

/** Tappable #tags; each opens that tag's listings (search handles the #tag intent). */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun HashtagRow(tags: List<String>, onTag: ((String) -> Unit)?) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        tags.forEach { tag ->
            SuggestionChip(
                onClick = { onTag?.invoke(tag) },
                enabled = onTag != null,
                label = { Text("#$tag") },
                shape = CircleShape,
                colors = SuggestionChipDefaults.suggestionChipColors(
                    labelColor = MaterialTheme.colorScheme.primary,
                    disabledLabelColor = MaterialTheme.colorScheme.primary,
                ),
            )
        }
    }
}

/** Photo-only listing: the photos take the clip's place, swipeable, with dots. */
@Composable
private fun PhotoHero(card: ListingCard) {
    val pager = rememberPagerState(pageCount = { card.images.size.coerceAtLeast(1) })
    var viewing by remember { mutableStateOf<Int?>(null) }
    Box(Modifier.fillMaxSize()) {
        HorizontalPager(pager, Modifier.fillMaxSize()) { i ->
            AsyncImage(
                cldSized(card.images.getOrNull(i) ?: card.cover, 1440),
                "Photo ${i + 1} of ${card.images.size}. Tap to view full screen",
                Modifier.fillMaxSize().clickable { viewing = i },
                contentScale = ContentScale.Crop,
            )
        }
        viewing?.let { start ->
            PhotoViewer(card.images.map { cldSized(it, 2048) }, start, onClose = { viewing = null }, thumbs = card.images.map { cldSized(it, 160) })
        }
        if (card.images.size > 1) {
            Row(
                Modifier.align(Alignment.BottomCenter).padding(bottom = 44.dp),
                horizontalArrangement = Arrangement.spacedBy(5.dp),
            ) {
                repeat(card.images.size) { i ->
                    Box(
                        Modifier.size(width = if (i == pager.currentPage) 16.dp else 6.dp, height = 6.dp).clip(CircleShape)
                            .background(Color.White.copy(alpha = if (i == pager.currentPage) 1f else 0.5f)),
                    )
                }
            }
        }
    }
}

/** Full-screen player: tap to pause, drag the bar to seek, swipe down (or back) to close. */
@OptIn(UnstableApi::class)
@Composable
private fun FullScreenClip(player: ExoPlayer, muted: Boolean, onMute: () -> Unit, onClose: () -> Unit) {
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val appear = remember { Animatable(0.94f) }
        LaunchedEffect(Unit) { appear.animateTo(1f, spring(dampingRatio = 0.85f, stiffness = 420f)) }
        var dragY by remember { mutableFloatStateOf(0f) }
        var playing by remember { mutableStateOf(player.isPlaying) }
        var position by remember { mutableFloatStateOf(0f) }
        var seeking by remember { mutableStateOf(false) }
        LaunchedEffect(player) {
            while (true) {
                if (!seeking) {
                    val d = player.duration.takeIf { it > 0 } ?: 1L
                    position = (player.currentPosition.toFloat() / d).coerceIn(0f, 1f)
                    playing = player.isPlaying
                }
                delay(120)
            }
        }
        val closeAt = with(LocalDensity.current) { 140.dp.toPx() }
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = (1f - kotlin.math.abs(dragY) / (closeAt * 3)).coerceIn(0.4f, 1f)))
                .pointerInput(Unit) {
                    detectVerticalDragGestures(
                        onDragEnd = { if (kotlin.math.abs(dragY) > closeAt) onClose() else dragY = 0f },
                        onDragCancel = { dragY = 0f },
                    ) { _, dy -> dragY += dy }
                }
                .clickable(onClickLabel = if (playing) "Pause" else "Play") {
                    if (player.isPlaying) player.pause() else player.play()
                    playing = player.isPlaying
                },
        ) {
            ContentFrame(
                player = player,
                modifier = Modifier.fillMaxSize().graphicsLayer {
                    translationY = dragY
                    scaleX = appear.value
                    scaleY = appear.value
                },
                contentScale = ContentScale.Fit,
            )
            if (!playing) {
                Icon(Icons.Rounded.PlayArrow, "Paused", Modifier.align(Alignment.Center).size(72.dp), tint = Color.White.copy(alpha = 0.85f))
            }
            Row(
                Modifier.align(Alignment.TopStart).fillMaxWidth().statusBarsPadding().padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = onClose, modifier = Modifier.size(44.dp).glass()) { Icon(Icons.Rounded.Close, "Close", tint = Color.White) }
                Spacer(Modifier.weight(1f))
                IconButton(onClick = onMute, modifier = Modifier.size(44.dp).glass()) {
                    Icon(
                        if (muted) Icons.AutoMirrored.Rounded.VolumeOff else Icons.AutoMirrored.Rounded.VolumeUp,
                        contentDescription = if (muted) "Unmute" else "Mute",
                        tint = Color.White,
                    )
                }
            }
            Slider(
                value = position,
                onValueChange = {
                    seeking = true
                    position = it
                },
                onValueChangeFinished = {
                    player.seekTo((position * (player.duration.takeIf { d -> d > 0 } ?: 0L)).toLong())
                    seeking = false
                },
                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 12.dp),
                colors = SliderDefaults.colors(thumbColor = Color.White, activeTrackColor = Color.White, inactiveTrackColor = Color.White.copy(alpha = 0.3f)),
            )
        }
    }
}

/** Your own item: edit it, or delete it (kept 30 days in Archived, restorable). */
@Composable
private fun OwnerActions(card: ListingCard, onEdit: () -> Unit, onDelete: () -> Unit, modifier: Modifier = Modifier) {
    var confirm by remember { mutableStateOf(false) }
    Row(modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        PikzuButton("Edit", onEdit, Modifier.weight(1f), style = PikzuButtonStyle.Marigold, icon = Icons.Rounded.Edit)
        if (card.status != "reserved" && card.status != "sold") {
            PikzuButton("Delete", { confirm = true }, Modifier.weight(1f), style = PikzuButtonStyle.Tonal, icon = Icons.Rounded.DeleteOutline)
        }
    }
    if (confirm) {
        AlertDialog(
            onDismissRequest = { confirm = false },
            title = { Text("Delete this listing?") },
            text = { Text("It moves to Archived for 30 days. Restore it any time before then.") },
            confirmButton = {
                TextButton(onClick = {
                    confirm = false
                    onDelete()
                }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { confirm = false }) { Text("Keep") } },
        )
    }
}

/** Public promo codes for this item: tap to copy, then paste at checkout. */
@Composable
private fun OffersSection(offers: List<Offer>) {
    val clipboard = LocalClipboardManager.current
    val context = LocalContext.current
    Text("Offers", style = MaterialTheme.typography.titleMedium)
    offers.forEach { o ->
        Row(
            Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(SaleRed.copy(alpha = 0.10f))
                .clickable(onClickLabel = "Copy code") {
                    clipboard.setText(AnnotatedString(o.code))
                    Toast.makeText(context, "${o.code} copied. Use it at checkout.", Toast.LENGTH_SHORT).show()
                }
                .padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Icon(Icons.Rounded.LocalOffer, null, tint = SaleRed)
            Column(Modifier.weight(1f)) {
                Text(o.code, style = MaterialTheme.typography.titleSmall)
                MutedText(if (o.byPikzu) "${o.label} · by Pikzu" else o.label)
            }
            Icon(Icons.Rounded.ContentCopy, "Copy", Modifier.size(18.dp))
        }
    }
}

