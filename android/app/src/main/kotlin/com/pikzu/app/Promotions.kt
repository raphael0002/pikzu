package com.pikzu.app

import androidx.compose.material3.LinearProgressIndicator
import com.pikzu.core.designsystem.StatusBadge
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.SaleRed
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.SegmentedTabs
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.designsystem.saleEndsLabel
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.ListingPatch
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.PromoCode
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.jsonOf
import com.pikzu.core.network.thumbUrl
import com.pikzu.core.network.userMessage
import com.pikzu.feature.sell.DiscountMode
import com.pikzu.feature.sell.salePriceFrom
import java.time.Duration
import java.time.Instant
import java.time.temporal.ChronoUnit
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive

/** Deal lengths: short and urgent (the API features sales ending within 3 days). */
private val DEAL_LENGTHS = listOf(Duration.ofHours(6), Duration.ofHours(24), Duration.ofDays(3))

private fun lengthLabel(d: Duration) = if (d.toHours() < 72) "${d.toHours()} h" else "${d.toDays()} days"

class PromotionsViewModel(private val api: PikzuApi) : ViewModel() {
    var listings by mutableStateOf<List<ListingCard>?>(null)
        private set
    var promos by mutableStateOf<List<PromoCode>>(emptyList())
        private set
    var boosts by mutableStateOf<List<com.pikzu.core.network.MyBoost>>(emptyList())
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    fun load() = act {
        listings = api.myListings().filter { it.status == "active" }
        promos = api.myPromos()
        boosts = api.myBoosts()
    }

    /** Puts [listing] on a deal: its sale price, ending after [length]. */
    fun startDeal(listing: ListingCard, salePriceRs: Long, length: Duration, onDone: () -> Unit) = act {
        val ends = Instant.now().plus(length).truncatedTo(ChronoUnit.MINUTES).toString()
        api.updateListing(listing.id, ListingPatch(salePricePaisa = JsonPrimitive(salePriceRs * 100), saleEndsAt = JsonPrimitive(ends)))
        listings = api.myListings().filter { it.status == "active" }
        onDone()
    }

    fun endDeal(listing: ListingCard) = act {
        api.updateListing(listing.id, ListingPatch(salePricePaisa = JsonNull, saleEndsAt = JsonNull))
        listings = api.myListings().filter { it.status == "active" }
    }

    fun createPromo(
        code: String,
        percent: Boolean,
        value: Long,
        minRs: Long,
        firstOrderOnly: Boolean,
        days: Int?,
        maxUses: Int?,
        public: Boolean,
        onDone: () -> Unit,
    ) = act {
        api.createPromo(
            jsonOf(
                "code" to code,
                "kind" to if (percent) "percent" else "amount",
                "value" to if (percent) value else value * 100,
                "minOrderPaisa" to minRs * 100,
                "firstOrderOnly" to firstOrderOnly,
                "public" to public,
                *listOfNotNull(
                    days?.let { "endsAt" to Instant.now().plus(Duration.ofDays(it.toLong())).toString() },
                    maxUses?.let { "maxUses" to it },
                ).toTypedArray(),
            ),
        )
        promos = api.myPromos()
        onDone()
    }

    fun setPromoActive(promo: PromoCode, active: Boolean) = act {
        api.setPromoActive(promo.id, active)
        promos = api.myPromos()
    }

    private fun act(block: suspend () -> Unit) {
        busy = true
        error = null
        viewModelScope.launch {
            apiCall { block() }.onFailure { error = it.userMessage() }
            busy = false
        }
    }
}

/** Promotions: Deals (timed price drops, featured) and Promo codes (what buyers type at checkout). */
@Composable
fun PromotionsScreen(onBack: () -> Unit, viewModel: PromotionsViewModel = org.koin.compose.viewmodel.koinViewModel()) {
    LaunchedEffect(Unit) { viewModel.load() }
    var tab by remember { mutableStateOf(0) }
    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            PageHeader("Promotions", Modifier.weight(1f))
        }
        SegmentedTabs(listOf("Deals", "Promo codes", "Ads"), tab, { tab = it }, Modifier.fillMaxWidth())
        ErrorText(viewModel.error)
        when (tab) {
            0 -> DealsTab(viewModel)
            1 -> PromoTab(viewModel)
            else -> AdsTab(viewModel)
        }
    }
}

@Composable
private fun DealsTab(viewModel: PromotionsViewModel) {
    var editing by remember { mutableStateOf<ListingCard?>(null) }
    MutedText("A short price drop with a countdown, shown in Explore's Deals.")
    val listings = viewModel.listings
    if (listings != null && listings.isEmpty()) EmptyState(Icons.Rounded.Bolt, "No live items", "List an item to run a deal on it.")
    listings?.forEach { l ->
        PikzuCard {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                AsyncImage(
                    l.thumbUrl(200),
                    null,
                    Modifier.size(52.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh),
                    contentScale = ContentScale.Crop,
                )
                Column(Modifier.weight(1f)) {
                    Text(l.title, style = MaterialTheme.typography.titleSmall, maxLines = 1)
                    val ends = saleEndsLabel(l.saleEndsAt)
                    if (l.salePricePaisa != null && ends != null) {
                        Text("${formatNpr(l.salePricePaisa!!)} · $ends", color = SaleRed, style = MaterialTheme.typography.labelLarge)
                    } else {
                        MutedText(formatNpr(l.nowPaisa))
                    }
                }
                if (l.onDeal || (l.salePricePaisa != null && l.saleEndsAt != null)) {
                    TextButton(onClick = { viewModel.endDeal(l) }, enabled = !viewModel.busy) { Text("End") }
                } else {
                    TextButton(onClick = { editing = l }, enabled = !viewModel.busy) { Text("Start deal") }
                }
            }
        }
    }
    editing?.let { l -> DealDialog(l, viewModel) { editing = null } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun DealDialog(listing: ListingCard, viewModel: PromotionsViewModel, onClose: () -> Unit) {
    var mode by remember { mutableStateOf(DiscountMode.Percent) }
    var input by remember { mutableStateOf("") }
    var length by remember { mutableStateOf(DEAL_LENGTHS[1]) }
    val priceRs = listing.pricePaisa / 100
    val sale = salePriceFrom(priceRs, mode, input)
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("Start a deal") },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                MutedText("${listing.title} · ${formatNpr(listing.pricePaisa)}")
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    SegmentedButton(mode == DiscountMode.Percent, { mode = DiscountMode.Percent; input = "" }, SegmentedButtonDefaults.itemShape(0, 2)) { Text("% off") }
                    SegmentedButton(mode == DiscountMode.Amount, { mode = DiscountMode.Amount; input = "" }, SegmentedButtonDefaults.itemShape(1, 2)) { Text("Rs off") }
                }
                OutlinedTextField(
                    input,
                    { input = it.filter(Char::isDigit).take(if (mode == DiscountMode.Percent) 2 else 9) },
                    label = { Text(if (mode == DiscountMode.Percent) "Discount" else "Amount off") },
                    suffix = if (mode == DiscountMode.Percent) ({ Text("%") }) else null,
                    prefix = if (mode == DiscountMode.Amount) ({ Text("Rs ") }) else null,
                    supportingText = { Text(sale?.let { "Buyers pay ${formatNpr(it * 100)}" } ?: if (input.isEmpty()) "" else "Not valid") },
                    isError = input.isNotEmpty() && sale == null,
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                )
                Text("Runs for", style = MaterialTheme.typography.labelLarge)
                FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    DEAL_LENGTHS.forEach { d -> FilterChip(length == d, { length = d }, label = { Text(lengthLabel(d)) }) }
                }
            }
        },
        confirmButton = {
            TextButton(onClick = { sale?.let { viewModel.startDeal(listing, it, length, onClose) } }, enabled = sale != null && !viewModel.busy) {
                Text("Start")
            }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}

@Composable
private fun PromoTab(viewModel: PromotionsViewModel) {
    var creating by remember { mutableStateOf(false) }
    MutedText("Codes buyers type at checkout. The discount comes off your price.")
    PikzuButton("New promo code", { creating = true }, style = PikzuButtonStyle.Marigold, icon = Icons.Rounded.Add)
    viewModel.promos.forEach { p ->
        PikzuCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(p.code, style = MaterialTheme.typography.titleMedium)
                    val off = if (p.kind == "percent") "${p.value}% off" else "${formatNpr(p.value)} off"
                    MutedText(
                        listOfNotNull(
                            off,
                            if (p.minOrderPaisa > 0) "over ${formatNpr(p.minOrderPaisa)}" else null,
                            if (p.firstOrderOnly) "first order" else null,
                            if (p.public) "shown on items" else "private",
                        ).joinToString(" · "),
                    )
                    MutedText(
                        listOfNotNull(
                            "${p.uses}${p.maxUses?.let { "/$it" } ?: ""} used",
                            if (p.discountGivenPaisa > 0) "${formatNpr(p.discountGivenPaisa)} given" else null,
                            p.endsAt?.let { "ends ${it.take(10)}" },
                        ).joinToString(" · "),
                    )
                }
                Switch(checked = p.active, onCheckedChange = { viewModel.setPromoActive(p, it) })
            }
        }
    }
    if (creating) NewPromoDialog(viewModel) { creating = false }
}

@Composable
private fun NewPromoDialog(viewModel: PromotionsViewModel, onClose: () -> Unit) {
    var code by remember { mutableStateOf("") }
    var percent by remember { mutableStateOf(true) }
    var value by remember { mutableStateOf("") }
    var min by remember { mutableStateOf("") }
    var first by remember { mutableStateOf(false) }
    var public by remember { mutableStateOf(true) }
    var days by remember { mutableStateOf("") }
    var uses by remember { mutableStateOf("") }
    val v = value.toLongOrNull()
    val valid = code.length in 3..20 && v != null && (if (percent) v in 1..90 else v >= 1)
    AlertDialog(
        onDismissRequest = onClose,
        title = { Text("New promo code") },
        text = {
            Column(Modifier.verticalScroll(rememberScrollState()), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                OutlinedTextField(
                    code,
                    { code = it.filter(Char::isLetterOrDigit).take(20).uppercase() },
                    label = { Text("Code") },
                    placeholder = { Text("DASHAIN10") },
                    singleLine = true,
                )
                SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                    SegmentedButton(percent, { percent = true }, SegmentedButtonDefaults.itemShape(0, 2)) { Text("% off") }
                    SegmentedButton(!percent, { percent = false }, SegmentedButtonDefaults.itemShape(1, 2)) { Text("Rs off") }
                }
                OutlinedTextField(
                    value,
                    { value = it.filter(Char::isDigit).take(7) },
                    label = { Text(if (percent) "Percent (1–90)" else "Amount") },
                    prefix = if (percent) null else ({ Text("Rs ") }),
                    suffix = if (percent) ({ Text("%") }) else null,
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                )
                OutlinedTextField(
                    min,
                    { min = it.filter(Char::isDigit).take(7) },
                    label = { Text("Minimum order") },
                    prefix = { Text("Rs ") },
                    placeholder = { Text("Optional") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                )
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    OutlinedTextField(
                        days,
                        { days = it.filter(Char::isDigit).take(3) },
                        Modifier.weight(1f),
                        label = { Text("Days") },
                        placeholder = { Text("No end") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    )
                    OutlinedTextField(
                        uses,
                        { uses = it.filter(Char::isDigit).take(5) },
                        Modifier.weight(1f),
                        label = { Text("Uses") },
                        placeholder = { Text("No limit") },
                        singleLine = true,
                        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    )
                }
                ToggleRow("Show on my items", public) { public = it }
                ToggleRow("First order only", first) { first = it }
                ErrorText(viewModel.error)
            }
        },
        confirmButton = {
            TextButton(
                onClick = {
                    viewModel.createPromo(code, percent, v ?: 0, min.toLongOrNull() ?: 0, first, days.toIntOrNull(), uses.toIntOrNull(), public, onClose)
                },
                enabled = valid && !viewModel.busy,
            ) { Text("Create") }
        },
        dismissButton = { TextButton(onClick = onClose) { Text("Cancel") } },
    )
}

@Composable
private fun ToggleRow(label: String, on: Boolean, onChange: (Boolean) -> Unit) {
    Row(verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f))
        Switch(on, onChange)
    }
}

/** Paid boosts: spend, status, impressions and how far through its run each one is. */
@Composable
private fun AdsTab(viewModel: PromotionsViewModel) {
    MutedText("Boost a live item from its menu on your shop page. Ads run after a quick review.")
    if (viewModel.boosts.isEmpty()) EmptyState(Icons.Rounded.Bolt, "No ads yet", "Boosted items show as Sponsored in feeds.")
    viewModel.boosts.forEach { b ->
        PikzuCard {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(b.listing.title, style = MaterialTheme.typography.titleSmall, maxLines = 1)
                    MutedText("${formatNpr(b.spendPaisa)} · ${b.hours} h · ${b.impressions} impressions")
                }
                StatusBadge(
                    when (b.status) {
                        "pending_review" -> "In review"
                        "active" -> "Running"
                        "rejected" -> "Rejected"
                        else -> "Ended"
                    },
                )
            }
            if (b.status == "active") {
                LinearProgressIndicator(progress = { b.progress }, Modifier.fillMaxWidth())
                saleEndsLabel(b.endsAt)?.let { MutedText(it) }
            }
            b.reviewNote?.takeIf { b.status == "rejected" }?.let { MutedText("Reason: $it") }
        }
    }
}

/** Simple bar chart (no library): one bar per day, the latest highlighted. */
@Composable
fun BarChart(values: List<Long>, labels: List<String>, modifier: Modifier = Modifier) {
    val max = (values.maxOrNull() ?: 0L).coerceAtLeast(1L)
    val bar = MaterialTheme.colorScheme.primary
    val dim = MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)
    Column(modifier) {
        Row(Modifier.fillMaxWidth().height(120.dp), horizontalArrangement = Arrangement.spacedBy(4.dp), verticalAlignment = Alignment.Bottom) {
            values.forEachIndexed { i, v ->
                val h = (v.toFloat() / max).coerceIn(0.03f, 1f)
                Box(
                    Modifier.weight(1f).fillMaxHeight(h)
                        .clip(RoundedCornerShape(topStart = 6.dp, topEnd = 6.dp))
                        .background(if (i == values.lastIndex) bar else dim),
                )
            }
        }
        Row(Modifier.fillMaxWidth()) {
            MutedText(labels.firstOrNull().orEmpty(), Modifier.weight(1f))
            MutedText(labels.lastOrNull().orEmpty())
        }
    }
}
