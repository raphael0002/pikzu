package com.pikzu.feature.discover

import com.pikzu.core.designsystem.ShopSkeleton
import com.pikzu.core.designsystem.ShareContent
import com.pikzu.core.designsystem.ShareSheet
import com.pikzu.core.designsystem.compactCount
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.runtime.setValue
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.ui.graphics.Color
import androidx.compose.material3.TextButton
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.Edit
import com.pikzu.core.designsystem.StatusBadge
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.shopLink
import android.content.Intent
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.expressiveClickable
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.material3.LoadingIndicator
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.ui.platform.LocalContext
import android.widget.Toast
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.designsystem.CropSpec
import com.pikzu.core.network.cldSized
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.animation.AnimatedContent
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.GridItemSpan
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.items
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.FavoriteBorder
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.PersonAdd
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.dp
import com.pikzu.core.designsystem.Avatar
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.FloatingNavClearance
import com.pikzu.core.designsystem.ListingTileSkeleton
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.SectionHeader
import com.pikzu.core.designsystem.VerifiedBadge
import com.pikzu.core.designsystem.glass
import com.pikzu.core.designsystem.prismGlow
import com.pikzu.core.network.Shop
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** Seller profile (case study: verified badge, followers, products with availability). */
@Composable
fun ShopScreen(
    handle: String,
    onBack: () -> Unit,
    onOpenListing: OpenListing,
    onSignIn: () -> Unit,
    /** Opens (or starts) a chat with the shop about [listingId]. */
    onMessage: (listingId: String) -> Unit = {},
    onEdit: (listingId: String) -> Unit = {},
    /** Owner: the Seller hub (profile, payouts, archived). */
    onManage: () -> Unit = {},
    /** Owner: pay Rs 100 to boost a live listing for 24 h. */
    onBoost: (listingId: String) -> Unit = {},
    viewModel: ShopViewModel = koinViewModel(key = "shop-$handle") { parametersOf(handle) },
) {
    val shop = viewModel.shop
    if (shop == null) {
        if (viewModel.error != null) {
            Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState())) {
                BackButton(onBack)
                EmptyState(Icons.Rounded.SearchOff, "Shop not found", viewModel.error.orEmpty(), action = "Go back", onAction = onBack)
            }
        } else {
            ShopSkeleton()
        }
        return
    }

    var sharingShop by remember { mutableStateOf(false) }
    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        modifier = Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 40.dp),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            val context = LocalContext.current
            val pickLogo = rememberPhotoPicker(CropSpec.Avatar, onPhoto = viewModel::setLogo, onError = { Toast.makeText(context, it, Toast.LENGTH_LONG).show() })
            ShopHeader(
                shop,
                onBack,
                onFollow = { viewModel.toggleFollow(onSignIn) },
                error = viewModel.error,
                onChangeLogo = if (viewModel.own) pickLogo else null,
                uploadingLogo = viewModel.uploadingLogo,
                own = viewModel.own,
                onMessage = shop.listings.firstOrNull()?.let { first -> { onMessage(first.id) } },
                onManage = onManage,
                onShare = { sharingShop = true },
            )
            if (sharingShop) {
                ShareSheet(
                    ShareContent(
                        title = shop.displayName,
                        subtitle = "@${shop.handle} · ${shop.listings.size} items",
                        link = shopLink(shop.handle),
                        imageUrl = cldSized(shop.avatarUrl, 320),
                    ),
                    onDismiss = { sharingShop = false },
                )
            }
        }
        val listings = viewModel.mine ?: shop.listings
        item(span = { GridItemSpan(maxLineSpan) }) { SectionHeader("Listings · ${listings.size}") }
        if (listings.isEmpty()) {
            item(span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(Icons.Rounded.Inventory2, "No items right now", "Follow @${shop.handle} to hear about the next drop.")
            }
        }
        items(listings, key = { it.id }) { card ->
            if (viewModel.own) {
                OwnTile(card, onOpenListing, onEdit = { onEdit(card.id) }, onDelete = { viewModel.archive(card.id) }, onBoost = { onBoost(card.id) })
            } else {
                CardTile(card, "shop", onOpenListing, onSave = null)
            }
        }
    }
}

@Composable
private fun ShopHeader(
    shop: Shop,
    onBack: () -> Unit,
    onFollow: () -> Unit,
    error: String?,
    onChangeLogo: (() -> Unit)?,
    uploadingLogo: Boolean,
    own: Boolean,
    onMessage: (() -> Unit)?,
    onManage: () -> Unit,
    onShare: () -> Unit,
) {
    Column(Modifier.fillMaxWidth().statusBarsPadding(), horizontalAlignment = Alignment.CenterHorizontally) {
        // Back sits in its own row below the status bar; the cover starts under it, never behind it.
        Row(Modifier.fillMaxWidth().padding(top = 4.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack, Modifier.offset(x = (-8).dp))
            Text("@${shop.handle}", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
        }
        Box(
            Modifier.fillMaxWidth().height(150.dp)
                .clip(MaterialTheme.shapes.extraLarge).background(MaterialTheme.colorScheme.surfaceContainerLowest).prismGlow(0.85f),
        )
        Box(Modifier.offset(y = (-44).dp)) {
            val logoModifier = if (onChangeLogo != null) {
                Modifier.semantics { contentDescription = "Change shop logo" }.expressiveClickable(onClick = onChangeLogo)
            } else {
                Modifier
            }
            Box(logoModifier) {
                Avatar(shop.displayName, size = 88.dp, imageUrl = cldSized(shop.avatarUrl, 320), ring = true)
                if (onChangeLogo != null) {
                    Box(
                        Modifier.align(Alignment.BottomEnd).size(28.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary),
                        contentAlignment = Alignment.Center,
                    ) {
                        if (uploadingLogo) LoadingIndicator(Modifier.size(20.dp), color = MaterialTheme.colorScheme.onPrimary)
                        else Icon(Icons.Rounded.PhotoCamera, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onPrimary)
                    }
                }
            }
        }
        Column(Modifier.offset(y = (-32).dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(shop.displayName, style = MaterialTheme.typography.headlineSmall)
                if (shop.verified) VerifiedBadge(size = 22.dp)
            }
            MutedText(listOfNotNull("@${shop.handle}", shop.city, if (shop.isPro) "Pro" else null).joinToString(" · "))
            if (!shop.bio.isNullOrBlank()) MutedText(shop.bio!!, textAlign = androidx.compose.ui.text.style.TextAlign.Center)
            Spacer(Modifier.height(6.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(28.dp)) {
                Stat(compactCount(shop.followers), "Followers")
                Stat(compactCount(shop.views), "Views")
                Stat(compactCount(shop.viewers), "Reach")
                Stat(shop.completedOrders.toString(), "Sold")
                Stat(shop.listings.size.toString(), "Listed")
            }
            Spacer(Modifier.height(8.dp))
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (own) {
                    PikzuButton("Edit shop", onManage, style = PikzuButtonStyle.Primary, icon = Icons.Rounded.Edit, fillWidth = false)
                    PikzuButton("Share", onShare, style = PikzuButtonStyle.Tonal, icon = Icons.Rounded.Share, fillWidth = false)
                } else {
                    AnimatedContent(shop.following, label = "follow") { following ->
                        PikzuButton(
                            text = if (following) "Following" else "Follow",
                            onClick = onFollow,
                            style = if (following) PikzuButtonStyle.Tonal else PikzuButtonStyle.Primary,
                            icon = if (following) Icons.Rounded.Check else Icons.Rounded.PersonAdd,
                            fillWidth = false,
                        )
                    }
                    if (onMessage != null) {
                        PikzuButton("Message", onMessage, style = PikzuButtonStyle.Tonal, icon = Icons.AutoMirrored.Rounded.Chat, fillWidth = false)
                    }
                    IconButton(onClick = onShare) { Icon(Icons.Rounded.Share, "Share shop") }
                }
            }
            ErrorText(error)
        }
    }
}

@Composable
private fun Stat(value: String, label: String) {
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(value, style = MaterialTheme.typography.titleLarge)
        Text(label, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** Wishlist (case study: saved products the buyer is watching). */
@Composable
fun SavedScreen(onBack: () -> Unit, onOpenListing: OpenListing, onSignIn: () -> Unit, onExplore: () -> Unit, viewModel: SavedViewModel = koinViewModel()) {
    LaunchedEffect(Unit) { viewModel.load() }
    val items = viewModel.items
    LazyVerticalGrid(
        columns = GridCells.Fixed(2),
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
        contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 8.dp, bottom = FloatingNavClearance),
        horizontalArrangement = Arrangement.spacedBy(14.dp),
        verticalArrangement = Arrangement.spacedBy(18.dp),
    ) {
        item(span = { GridItemSpan(maxLineSpan) }) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                BackButton(onBack)
                PageHeader("Saved", subtitle = items?.let { "${it.size} ${if (it.size == 1) "item" else "items"} you're watching" })
            }
        }
        item(span = { GridItemSpan(maxLineSpan) }) { ErrorText(viewModel.error) }
        when {
            viewModel.needsSignIn -> item(span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(Icons.Rounded.FavoriteBorder, "Sign in to keep a wishlist", "Save items with the heart and find them here.", action = "Sign in", onAction = onSignIn)
            }
            items == null -> items(4) { ListingTileSkeleton() }
            items.isEmpty() -> item(span = { GridItemSpan(maxLineSpan) }) {
                EmptyState(Icons.Rounded.FavoriteBorder, "Nothing saved yet", "Tap the heart on any clip, or double-tap the video.", action = "Explore", onAction = onExplore)
            }
            else -> items(items, key = { it.id }) { card ->
                CardTile(card, "saved", onOpenListing, onSave = { viewModel.unsave(it) }, modifier = Modifier.animateItem())
            }
        }
    }
}

/** The owner's tile: status when not live, and Edit / Delete in a menu. */
@Composable
private fun OwnTile(card: ListingCard, onOpen: OpenListing, onEdit: () -> Unit, onDelete: () -> Unit, onBoost: () -> Unit) {
    var menu by remember { mutableStateOf(false) }
    var confirmDelete by remember { mutableStateOf(false) }
    var confirmBoost by remember { mutableStateOf(false) }
    Box {
        CardTile(card, "shop", onOpen, onSave = null)
        if (card.status != "active") StatusBadge(card.status, Modifier.align(Alignment.TopStart).padding(8.dp), solid = true)
        Box(Modifier.align(Alignment.TopEnd).padding(4.dp)) {
            IconButton(onClick = { menu = true }, modifier = Modifier.size(36.dp).clip(CircleShape).background(Color.Black.copy(alpha = 0.45f))) {
                Icon(Icons.Rounded.MoreVert, "Manage listing", tint = Color.White)
            }
            DropdownMenu(menu, onDismissRequest = { menu = false }) {
                DropdownMenuItem(text = { Text("Edit") }, leadingIcon = { Icon(Icons.Rounded.Edit, null) }, onClick = {
                    menu = false
                    onEdit()
                })
                if (card.status == "active") {
                    DropdownMenuItem(text = { Text("Boost 24h · Rs 100") }, leadingIcon = { Icon(Icons.Rounded.Bolt, null) }, onClick = {
                        menu = false
                        confirmBoost = true
                    })
                }
                if (card.status != "reserved" && card.status != "sold") {
                    DropdownMenuItem(text = { Text("Delete") }, leadingIcon = { Icon(Icons.Rounded.Delete, null) }, onClick = {
                        menu = false
                        confirmDelete = true
                    })
                }
            }
        }
    }
    if (confirmBoost) {
        AlertDialog(
            onDismissRequest = { confirmBoost = false },
            title = { Text("Boost for 24 hours?") },
            text = { Text("Rs 100 puts \"${card.title}\" higher in feeds for a day. You'll pay with eSewa next.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmBoost = false
                    onBoost()
                }) { Text("Continue to pay") }
            },
            dismissButton = { TextButton(onClick = { confirmBoost = false }) { Text("Not now") } },
        )
    }
    if (confirmDelete) {
        AlertDialog(
            onDismissRequest = { confirmDelete = false },
            title = { Text("Delete this listing?") },
            text = { Text("It moves to Archived in your Seller hub for 30 days, so you can restore it.") },
            confirmButton = {
                TextButton(onClick = {
                    confirmDelete = false
                    onDelete()
                }) { Text("Delete") }
            },
            dismissButton = { TextButton(onClick = { confirmDelete = false }) { Text("Keep") } },
        )
    }
}

