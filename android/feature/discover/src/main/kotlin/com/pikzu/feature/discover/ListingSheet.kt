package com.pikzu.feature.discover

import com.pikzu.core.network.thumbUrl
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.Chat
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.LocalOffer
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.produceState
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.resolveMediaUrl
import kotlin.math.ceil
import kotlin.math.roundToLong
import kotlinx.coroutines.launch
import org.koin.compose.koinInject

// ---- offer rules (mirror apps/api offer.service: 30 % of asking .. asking - Rs 1) ---------------

private const val MIN_OFFER_RATIO = 0.3

fun offerRange(askingPaisa: Long): LongRange = ceil(askingPaisa * MIN_OFFER_RATIO).toLong()..(askingPaisa - 100)

/** Why an offer can't be sent, in words the buyer can act on; null when it can. */
fun offerProblem(amountPaisa: Long?, askingPaisa: Long): String? {
    val range = offerRange(askingPaisa)
    return when {
        amountPaisa == null || amountPaisa <= 0 -> "Enter an amount"
        amountPaisa >= askingPaisa -> "That's the full price — just buy it"
        amountPaisa < range.first -> "Offer at least ${formatNpr(range.first)}"
        else -> null
    }
}

/** 10 / 15 / 20 % off, rounded to whole Rs 10, kept inside the allowed range. */
fun suggestedOffers(askingPaisa: Long): List<Long> {
    val range = offerRange(askingPaisa)
    return listOf(0.9, 0.85, 0.8)
        .map { ((askingPaisa * it) / 1_000.0).roundToLong() * 1_000 }
        .filter { it in range }
        .distinct()
}

// ---- details sheet (feed) -----------------------------------------------------------------------

/**
 * Item details rising from the clip's product strip: the video keeps playing above the dimmed edge,
 * drag down or back returns to it. Actions hide the sheet first, then navigate, so motion never jumps.
 */
@Composable
fun ListingSheet(
    card: ListingCard,
    onDismiss: () -> Unit,
    onBuy: (String) -> Unit,
    onMessage: (String) -> Unit,
    onOffer: (ListingCard) -> Unit,
    onOpenShop: (String) -> Unit,
    onTag: ((String) -> Unit)? = null,
) {
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    fun closeThen(action: () -> Unit) {
        scope.launch { sheet.hide() }.invokeOnCompletion {
            onDismiss()
            action()
        }
    }
    val maxHeight = (LocalConfiguration.current.screenHeightDp * 0.86f).dp
    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheet,
        scrimColor = Color.Black.copy(alpha = 0.36f),
        containerColor = MaterialTheme.colorScheme.background,
    ) {
        Column(Modifier.fillMaxWidth().heightIn(max = maxHeight)) {
            Column(
                Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp).padding(bottom = 12.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                ListingInfo(card, onOpenShop = { closeThen { onOpenShop(it) } }, onTag = onTag?.let { open -> { tag -> closeThen { open(tag) } } })
            }
            ListingActions(
                card,
                onBuy = { closeThen { onBuy(card.id) } },
                onMessage = { closeThen { onMessage(card.id) } },
                onOffer = { closeThen { onOffer(card) } },
                modifier = Modifier.padding(horizontal = 20.dp, vertical = 12.dp),
            )
        }
    }
}

/** Offer · Ask · Buy (the one loud action). Shared by the sheet and the listing page. */
@Composable
internal fun ListingActions(card: ListingCard, onBuy: () -> Unit, onMessage: () -> Unit, onOffer: () -> Unit, modifier: Modifier = Modifier) {
    val active = card.status == "active" || card.pendingOrderId != null
    // Two rows so the all-in price on Buy is never truncated on small phones.
    Column(modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PikzuButton("Ask", onMessage, Modifier.weight(1f), style = PikzuButtonStyle.Tonal, icon = Icons.AutoMirrored.Rounded.Chat)
            // Offers only where the seller said the price is negotiable.
            if (card.negotiable) {
                PikzuButton("Make offer", onOffer, Modifier.weight(1f), style = PikzuButtonStyle.Tonal, icon = Icons.Rounded.LocalOffer, enabled = active)
            }
        }
        PikzuButton(
            text = when (card.status) {
                "active" -> "Buy · ${formatNpr(card.totalFromPaisa)}"
                "reserved" -> "Reserved by a buyer"
                else -> "Sold"
            },
            onClick = onBuy,
            style = PikzuButtonStyle.Marigold,
            enabled = active,
        )
    }
}

// ---- offer sheet ----------------------------------------------------------------------------------

/**
 * Make an offer, optionally bundling more active items from the same shop (max 5, one conversation),
 * so bargaining happens in-app and stays protected. [onSubmit] gets the listing ids and total paisa.
 */
@Composable
fun OfferSheet(
    card: ListingCard,
    busy: Boolean,
    error: String?,
    onDismiss: () -> Unit,
    onSubmit: (listingIds: List<String>, amountPaisa: Long) -> Unit,
) {
    val api: PikzuApi = koinInject()
    val others by produceState(emptyList<ListingCard>(), card.seller.handle) {
        apiCall { api.shop(card.seller.handle) }.onSuccess { shop ->
            value = shop.listings.filter { it.id != card.id && it.status == "active" }.take(8)
        }
    }
    var bundle by remember { mutableStateOf(emptySet<String>()) }
    var rupees by remember { mutableStateOf("") }
    val asking = card.nowPaisa + others.filter { it.id in bundle }.sumOf { it.nowPaisa }
    val amount = rupees.toLongOrNull()?.times(100)
    val problem = offerProblem(amount, asking)

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        // Scrolls so the amount field and Send stay reachable above the keyboard.
        Column(
            Modifier.verticalScroll(rememberScrollState()).imePadding().padding(horizontal = 20.dp).padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text("Make an offer", style = MaterialTheme.typography.headlineSmall)
            MutedText("The seller can accept, decline or counter. Offers last 24 hours; you pay only if you buy.")
            if (others.isNotEmpty()) {
                Text("Bundle more from @${card.seller.handle}", style = MaterialTheme.typography.titleSmall)
                LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(end = 8.dp)) {
                    items(others, key = { it.id }) { other ->
                        val selected = other.id in bundle
                        BundleTile(other, selected) {
                            bundle = when {
                                selected -> bundle - other.id
                                bundle.size < 4 -> bundle + other.id
                                else -> bundle
                            }
                        }
                    }
                }
            }
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(if (bundle.isEmpty()) "Asking" else "Asking for ${bundle.size + 1} items", style = MaterialTheme.typography.bodyMedium, modifier = Modifier.weight(1f))
                Text(formatNpr(asking), style = MaterialTheme.typography.titleMedium)
            }
            OutlinedTextField(
                value = rupees,
                onValueChange = { rupees = it.filter(Char::isDigit).take(7) },
                modifier = Modifier.fillMaxWidth(),
                label = { Text("Your offer") },
                prefix = { Text("Rs ") },
                singleLine = true,
                isError = rupees.isNotEmpty() && problem != null,
                supportingText = { Text(if (rupees.isNotEmpty() && problem != null) problem else "Between ${formatNpr(offerRange(asking).first)} and ${formatNpr(offerRange(asking).last)}") },
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                shape = MaterialTheme.shapes.medium,
            )
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                suggestedOffers(asking).forEach { suggestion ->
                    AssistChip(onClick = { rupees = (suggestion / 100).toString() }, label = { Text(formatNpr(suggestion)) }, shape = CircleShape)
                }
            }
            ErrorText(error)
            PikzuButton(
                "Send offer",
                { if (amount != null) onSubmit(listOf(card.id) + bundle, amount) },
                style = PikzuButtonStyle.Marigold,
                enabled = problem == null,
                loading = busy,
            )
        }
    }
}

@Composable
private fun BundleTile(card: ListingCard, selected: Boolean, onToggle: () -> Unit) {
    Column(Modifier.width(88.dp).expressiveClickable(onClick = onToggle), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Box(
            Modifier
                .size(88.dp)
                .clip(MaterialTheme.shapes.medium)
                .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                .then(if (selected) Modifier.border(2.5.dp, Pikzu.colors.marigold, MaterialTheme.shapes.medium) else Modifier),
        ) {
            AsyncImage(card.thumbUrl(240), null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
            if (selected) {
                Icon(
                    Icons.Rounded.CheckCircle,
                    contentDescription = "Added",
                    tint = Pikzu.colors.marigold,
                    modifier = Modifier.align(Alignment.TopEnd).padding(4.dp).clip(CircleShape).background(Color.White),
                )
            }
        }
        Text(formatNpr(card.nowPaisa), style = MaterialTheme.typography.labelMedium, maxLines = 1)
    }
}
