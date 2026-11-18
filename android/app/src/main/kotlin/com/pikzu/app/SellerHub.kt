package com.pikzu.app

import androidx.compose.foundation.layout.Spacer
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.foundation.border
import com.pikzu.core.designsystem.DashboardSkeleton
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.SegmentedTabs
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.Sell
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.TextButton
import androidx.compose.material3.AlertDialog
import com.pikzu.core.network.jsonOf
import com.pikzu.core.network.PromoCode
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.material3.HorizontalDivider
import com.pikzu.core.designsystem.compactCount
import com.pikzu.core.network.SellerEarnings
import androidx.compose.material.icons.rounded.Storefront
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.PaymentLogo
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.material.icons.rounded.Restore
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.Edit
import com.pikzu.feature.sell.daysLeft
import com.pikzu.core.network.ArchivedListing
import androidx.compose.material.icons.rounded.Payments
import com.pikzu.core.designsystem.IconTile
import androidx.compose.ui.semantics.Role
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.Switch
import android.widget.Toast
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.designsystem.CropSpec
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.Avatar
import android.app.Application
import androidx.compose.material3.LoadingIndicator
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.layout.Box
import androidx.compose.material.icons.rounded.PhotoCamera
import kotlinx.coroutines.withContext
import kotlinx.coroutines.Dispatchers
import android.net.Uri
import com.pikzu.core.network.cldSized
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.activity.compose.rememberLauncherForActivityResult
import com.pikzu.core.network.thumbUrl
import com.pikzu.core.designsystem.rememberConfirmer
import com.pikzu.core.network.Consignor
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Bolt
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.ui.draw.clip
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.SectionHeader
import com.pikzu.core.designsystem.StatCard
import com.pikzu.core.designsystem.StatusBadge
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.FilterChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PrimaryButton
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.NewPayoutMethod
import com.pikzu.core.network.PayoutMethod
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.SellerProfile
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.resolveMediaUrl
import com.pikzu.core.network.userMessage
import com.pikzu.feature.checkout.openCustomTab
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel

/** Mirrors the API's payout-method rules so the form explains itself before a round trip. */
fun payoutError(method: String, accountName: String, accountNumber: String, bankName: String): String? = when {
    accountName.trim().length < 2 -> "Enter the account holder's name"
    !Regex("[0-9]{6,20}").matches(accountNumber.trim()) -> "Wallet ID or account number: 6–20 digits"
    method == "bank" && bankName.trim().length < 2 -> "Enter the bank name"
    else -> null
}


private val MOBILE = Regex("9[678][0-9]{8}")

/** Mirrors the API: a name, and an optional Nepali mobile (96/97/98 + 8 digits). */
fun consignorError(name: String, phone: String): String? = when {
    name.trim().length < 2 -> "Enter the owner's name"
    phone.isNotEmpty() && !MOBILE.matches(phone) -> "Mobile number: 10 digits starting 96, 97 or 98"
    else -> null
}

/** "Owner Rs 900 · Shop Rs 600" for a price and the owner's share in basis points. */
fun consignmentSplit(pricePaisa: Long, ownerShareBps: Int): String {
    val owner = pricePaisa * ownerShareBps / 10_000
    return "Owner ${formatNpr(owner)} · Shop ${formatNpr(pricePaisa - owner)}"
}

class SellerHubViewModel(private val app: Application, private val api: PikzuApi) : ViewModel() {
    var uploadingLogo by mutableStateOf(false)
        private set

    /** Cash on delivery on/off: flips at once, rolls back if the server says no. */
    fun setAcceptsCod(on: Boolean) {
        val before = profile ?: return
        profile = before.copy(acceptsCod = on)
        viewModelScope.launch {
            apiCall { api.setAcceptsCod(on) }.onFailure {
                profile = before
                error = it.userMessage()
            }
        }
    }

    /** Delete = archive (restorable for 30 days). Moves the card from My listings to Archived. */
    fun archive(listingId: String) {
        busy = true
        viewModelScope.launch {
            apiCall { api.archiveListing(listingId) }
                .onSuccess {
                    listings = listings.filterNot { it.id == listingId }
                    archived = runCatching { api.archivedListings() }.getOrDefault(archived)
                }
                .onFailure { error = it.userMessage() }
            busy = false
        }
    }

    fun restore(listingId: String) {
        busy = true
        viewModelScope.launch {
            apiCall { api.restoreListing(listingId) }
                .onSuccess { card ->
                    archived = archived.filterNot { it.id == listingId }
                    listings = listOf(card) + listings
                }
                .onFailure { error = it.userMessage() }
            busy = false
        }
    }

    /** Shop logo shown on the shop page, feed rail, listing pages and chats. */
    fun setLogo(bytes: ByteArray) {
        uploadingLogo = true
        viewModelScope.launch {
            apiCall {
                val url = api.uploadPhoto(bytes, "shop")
                api.setShopAvatar(url)
                profile = profile?.copy(avatarUrl = url)
            }.onFailure { error = it.userMessage() }
            uploadingLogo = false
        }
    }

    var consignors by mutableStateOf<List<Consignor>>(emptyList())
        private set
    var profile by mutableStateOf<SellerProfile?>(null)
        private set
    var listings by mutableStateOf<List<ListingCard>>(emptyList())
        private set
    var archived by mutableStateOf<List<ArchivedListing>>(emptyList())
        private set
    var payout by mutableStateOf<PayoutMethod?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var saved by mutableStateOf(false)
        private set
    var earnings by mutableStateOf<SellerEarnings?>(null)
        private set
    fun load() {
        viewModelScope.launch {
            apiCall {
                coroutineScope {
                    val p = async { api.sellerProfile() }
                    val l = async { api.myListings() }
                    val m = async { api.payoutMethod() }
                    val e = async { runCatching { api.sellerEarnings() }.getOrNull() }
                    profile = p.await()
                    earnings = e.await()
                    listings = l.await()
                    archived = runCatching { api.archivedListings() }.getOrDefault(emptyList())
                    payout = m.await()
                }
                if (profile?.type == "shop") consignors = api.consignors()
            }.onFailure { error = it.userMessage() }
        }
    }

    fun addConsignor(name: String, phone: String, shareBps: Int, onDone: () -> Unit) = act {
        api.addConsignor(name.trim(), phone.ifEmpty { null }, shareBps)
        consignors = api.consignors()
        onDone()
    }

    fun savePayout(method: NewPayoutMethod) = act {
        api.setPayoutMethod(method)
        payout = api.payoutMethod()
        saved = true
    }

    private fun act(block: suspend () -> Unit) {
        busy = true
        error = null
        saved = false
        viewModelScope.launch {
            apiCall { block() }.onFailure { error = it.userMessage() }
            busy = false
        }
    }
}

@Composable
fun SellerHubScreen(
    onBack: () -> Unit = {},
    onShop: (String) -> Unit = {},
    onPromotions: () -> Unit = {},
    onArchived: () -> Unit = {},
    onVerification: () -> Unit = {},
    viewModel: SellerHubViewModel = koinViewModel(),
) {
    LaunchedEffect(Unit) { viewModel.load() }
    val context = LocalContext.current
    val profile = viewModel.profile
    if (profile == null) {
        if (viewModel.error != null) ScreenColumn(Modifier.statusBarsPadding()) { ErrorText(viewModel.error) } else DashboardSkeleton()
        return
    }

    val confirm = rememberConfirmer()
    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            PageHeader("Seller hub", Modifier.weight(1f), subtitle = "@${profile.handle}")
            val context = LocalContext.current
            val pickLogo = rememberPhotoPicker(CropSpec.Avatar, onPhoto = viewModel::setLogo, onError = { Toast.makeText(context, it, Toast.LENGTH_LONG).show() })
            Box(Modifier.padding(end = 4.dp).semantics { contentDescription = "Change shop logo" }.expressiveClickable { pickLogo() }) {
                Avatar(profile.displayName, size = 56.dp, ring = true, imageUrl = cldSized(profile.avatarUrl, 224))
                Box(
                    Modifier.align(Alignment.BottomEnd).size(22.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary),
                    contentAlignment = Alignment.Center,
                ) {
                    if (viewModel.uploadingLogo) LoadingIndicator(Modifier.size(16.dp), color = MaterialTheme.colorScheme.onPrimary)
                    else Icon(Icons.Rounded.PhotoCamera, null, Modifier.size(13.dp), tint = MaterialTheme.colorScheme.onPrimary)
                }
            }
        }
        val earnings = viewModel.earnings
        val stats = earnings?.stats
        if (earnings != null) EarningsCard(earnings, profile.payoutHoldDays)
        Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            StatCard("To ship", (stats?.ordersToShip ?: 0).toString(), Modifier.weight(1f).fillMaxHeight(), highlighted = (stats?.ordersToShip ?: 0) > 0)
            StatCard("Live", "${stats?.liveListings ?: 0}/${profile.listingLimit}", Modifier.weight(1f).fillMaxHeight())
            StatCard("Sold", compactCount(stats?.completedOrders ?: 0), Modifier.weight(1f).fillMaxHeight())
        }
        if (earnings != null && earnings.series.isNotEmpty()) TrendCard(earnings)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            HubTile(Icons.Rounded.Storefront, "My listings", "${stats?.liveListings ?: 0} live", Modifier.weight(1f)) { onShop(profile.handle) }
            HubTile(Icons.Rounded.Sell, "Promotions", "Deals & codes", Modifier.weight(1f), onPromotions)
        }
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            HubTile(Icons.Rounded.Restore, "Archived", if (viewModel.archived.isEmpty()) "Nothing deleted" else "${viewModel.archived.size} to restore", Modifier.weight(1f), onArchived)
            HubTile(Icons.Rounded.Verified, "Verification", verificationLabel(profile.kycStatus).substringBefore(" ·"), Modifier.weight(1f), onClick = onVerification)
        }

        if (profile.type == "shop") {
            SectionHeader("Sell for me")
            PikzuCard {
                MutedText("Selling for others? Add owners to split payouts.")
                viewModel.consignors.forEach { c ->
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(c.name, style = MaterialTheme.typography.titleSmall)
                            MutedText(listOfNotNull(c.phoneMasked, "owner keeps ${c.defaultShareBps / 100}%").joinToString(" · "))
                        }
                    }
                }
                ConsignorForm(busy = viewModel.busy) { name, phone, share, done -> viewModel.addConsignor(name, phone, share, done) }
            }
        }

        SectionHeader("Settings")
        PikzuCard {
            Row(
                Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium)
                    .toggleable(profile.acceptsCod, role = Role.Switch) { on ->
                        if (on) viewModel.setAcceptsCod(true)
                        else confirm.ask(
                            title = "Turn off cash on delivery?",
                            body = "Buyers will have to pay online with eSewa or Khalti. Orders already placed with cash on delivery are not affected.",
                            confirm = "Turn off",
                        ) { viewModel.setAcceptsCod(false) }
                    }
                    .padding(vertical = 6.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                IconTile(Icons.Rounded.Payments)
                Column(Modifier.weight(1f)) {
                    Text("Cash on delivery", style = MaterialTheme.typography.titleSmall)
                    MutedText(if (profile.acceptsCod) "On · orders under Rs 5,000" else "Off · online payment only")
                }
                Switch(checked = profile.acceptsCod, onCheckedChange = null)
            }
        }
        SectionHeader("Payouts")
        PikzuCard {
            MutedText(
                viewModel.payout?.let { "${it.method.replaceFirstChar { c -> c.uppercase() }} ${it.accountNumberMasked} · ${it.accountName}" }
                    ?: "Where should we send your money?",
            )
            PayoutForm(busy = viewModel.busy, onSave = { method ->
                confirm.ask(
                    "Change where you get paid?",
                    "Future payouts go to ${method.method} ending ${method.accountNumber.takeLast(4)} (${method.accountName}). Check the details carefully.",
                    "Save payout method",
                ) { viewModel.savePayout(method) }
            })
        }
        ErrorText(viewModel.error)
        confirm.Host()
        if (viewModel.saved) Text("Payout method saved.", color = Pikzu.colors.protectedMoney)
    }
}

@Composable
private fun ConsignorForm(busy: Boolean, onAdd: (name: String, phone: String, shareBps: Int, done: () -> Unit) -> Unit) {
    var open by remember { mutableStateOf(false) }
    var name by remember { mutableStateOf("") }
    var phone by remember { mutableStateOf("") }
    var share by remember { mutableStateOf(6_000) }
    if (!open) {
        PikzuButton("Add an owner", { open = true }, style = PikzuButtonStyle.Tonal, fillWidth = false)
        return
    }
    OutlinedTextField(name, { name = it.take(80) }, Modifier.fillMaxWidth(), label = { Text("Owner name") }, singleLine = true)
    OutlinedTextField(
        phone,
        { phone = it.filter(Char::isDigit).take(10) },
        Modifier.fillMaxWidth(),
        label = { Text("Mobile (optional)") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Phone),
    )
    Text("Owner keeps", style = MaterialTheme.typography.labelLarge)
    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf(5_000, 6_000, 7_000, 8_000).forEach { bps ->
            FilterChip(selected = share == bps, onClick = { share = bps }, label = { Text("${bps / 100}%") })
        }
    }
    MutedText("On a Rs 1,000 item: " + consignmentSplit(100_000L, share))
    val problem = consignorError(name, phone)
    if (name.isNotEmpty() && problem != null) ErrorText(problem)
    PikzuButton(
        "Save owner",
        {
            onAdd(name, phone, share) {
                open = false
                name = ""
                phone = ""
            }
        },
        enabled = problem == null,
        loading = busy,
    )
}

@Composable
private fun PayoutForm(busy: Boolean, onSave: (NewPayoutMethod) -> Unit) {
    var method by remember { mutableStateOf("esewa") }
    var name by remember { mutableStateOf("") }
    var number by remember { mutableStateOf("") }
    var bank by remember { mutableStateOf("") }
    var problem by remember { mutableStateOf<String?>(null) }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        listOf("esewa" to "eSewa", "khalti" to "Khalti", "bank" to "Bank").forEach { (key, label) ->
            FilterChip(
                selected = method == key,
                onClick = { method = key },
                label = { Text(label) },
                leadingIcon = { PaymentLogo(key, size = 22.dp) },
            )
        }
    }
    OutlinedTextField(name, { name = it }, Modifier.fillMaxWidth(), label = { Text("Account holder name") }, singleLine = true)
    OutlinedTextField(
        number,
        { number = it.filter(Char::isDigit).take(20) },
        Modifier.fillMaxWidth(),
        label = { Text(if (method == "bank") "Account number" else "Wallet ID (mobile number)") },
        singleLine = true,
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
    )
    if (method == "bank") {
        OutlinedTextField(bank, { bank = it }, Modifier.fillMaxWidth(), label = { Text("Bank name") }, singleLine = true)
        MutedText("Bank transfers are for payouts over Rs 50,000 a day.")
    }
    ErrorText(problem)
    PrimaryButton(
        text = "Save payout method",
        enabled = !busy,
        onClick = {
            problem = payoutError(method, name, number, bank)
            if (problem == null) onSave(NewPayoutMethod(method, name.trim(), number.trim(), bank.trim().takeIf { method == "bank" }))
        },
    )
}

/** Money first: what you can be paid now, what is held for open orders, and payout history. */
@Composable
private fun EarningsCard(e: SellerEarnings, holdDays: Int) {
    PikzuCard {
        Text("Available to pay out", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Text(formatNpr(e.availablePaisa), style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.ExtraBold)
        Row(horizontalArrangement = Arrangement.spacedBy(20.dp)) {
            Column {
                MutedText("Held for open orders")
                Text(formatNpr(e.heldPaisa), style = MaterialTheme.typography.titleMedium)
            }
            Column {
                MutedText("Paid out")
                Text(formatNpr(e.paidOutPaisa), style = MaterialTheme.typography.titleMedium)
            }
        }
        if (e.payouts.isNotEmpty()) {
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            Text("Payouts", style = MaterialTheme.typography.titleSmall)
            e.payouts.take(5).forEach { p ->
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Column(Modifier.weight(1f)) {
                        Text(formatNpr(p.amountPaisa), style = MaterialTheme.typography.bodyLarge)
                        MutedText("${p.batchDate.take(10)} · ${p.method.replaceFirstChar { it.uppercase() }}")
                    }
                    StatusBadge(if (p.status == "paid") "Paid" else p.status.replaceFirstChar { it.uppercase() })
                }
            }
        }
    }
}

/** A quick action tile: icon, title and one line of state. */
@Composable
private fun HubTile(icon: ImageVector, title: String, detail: String, modifier: Modifier = Modifier, onClick: () -> Unit) {
    // Reads as a button: tinted icon disc, outline, and an arrow in the corner; presses scale.
    Column(
        modifier.clip(MaterialTheme.shapes.large).background(MaterialTheme.colorScheme.surfaceContainerLow)
            .border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.large)
            .expressiveClickable(onClick = onClick).padding(14.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(
                Modifier.size(40.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary.copy(alpha = 0.14f)),
                contentAlignment = Alignment.Center,
            ) { Icon(icon, null, Modifier.size(22.dp), tint = MaterialTheme.colorScheme.primary) }
            Spacer(Modifier.weight(1f))
            Icon(Icons.AutoMirrored.Rounded.ArrowForward, "Open $title", Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Text(title, style = MaterialTheme.typography.titleSmall)
        MutedText(detail)
    }
}

/** Last 14 days: views, orders or sales as bars, with the total. */
@Composable
private fun TrendCard(e: SellerEarnings) {
    var metric by remember { mutableIntStateOf(0) }
    PikzuCard {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Last 14 days", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            val total = when (metric) {
                0 -> compactCount(e.series.sumOf { it.views }.toInt())
                1 -> e.series.sumOf { it.orders }.toString()
                else -> formatNpr(e.series.sumOf { it.salesPaisa })
            }
            Text(total, style = MaterialTheme.typography.titleMedium)
        }
        SegmentedTabs(listOf("Views", "Orders", "Sales"), metric, { metric = it }, Modifier.fillMaxWidth())
        BarChart(
            e.series.map { d -> when (metric) { 0 -> d.views; 1 -> d.orders; else -> d.salesPaisa } },
            e.series.map { it.day.substring(5).replace('-', '/') },
            Modifier.fillMaxWidth(),
        )
    }
}

/** Deleted listings: kept 30 days, restorable exactly as they were. */
@Composable
fun ArchivedScreen(onBack: () -> Unit, viewModel: SellerHubViewModel = koinViewModel()) {
    LaunchedEffect(Unit) { viewModel.load() }
    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            PageHeader("Archived", Modifier.weight(1f), subtitle = "Deleted items stay 30 days")
        }
        if (viewModel.archived.isEmpty() && viewModel.profile != null) {
            EmptyState(Icons.Rounded.Restore, "Nothing archived", "Items you delete wait here for 30 days.")
        }
        viewModel.archived.forEach { item ->
            PikzuCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    AsyncImage(
                        cldSized(item.cover, 200),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(56.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh)
                            .graphicsLayer { alpha = 0.6f },
                    )
                    Column(Modifier.weight(1f)) {
                        Text(item.title, style = MaterialTheme.typography.titleSmall, maxLines = 1)
                        val left = daysLeft(item.purgeAt)
                        MutedText(if (left <= 1) "Deleted for good within a day" else "$left days left")
                    }
                    PikzuButton("Restore", { viewModel.restore(item.id) }, style = PikzuButtonStyle.Tonal, icon = Icons.Rounded.Restore, fillWidth = false, enabled = !viewModel.busy)
                }
            }
        }
        ErrorText(viewModel.error)
    }
}

