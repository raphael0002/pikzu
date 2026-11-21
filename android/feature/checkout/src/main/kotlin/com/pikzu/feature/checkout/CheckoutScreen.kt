package com.pikzu.feature.checkout

import com.pikzu.core.designsystem.FormSkeleton
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.TextButton
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.PaymentLogo
import com.pikzu.core.network.thumbUrl
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import android.content.Context
import androidx.browser.customtabs.CustomTabsIntent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.selection.selectable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Edit
import androidx.compose.material.icons.rounded.Home
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.core.net.toUri
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.DropdownField
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.NEPAL_PROVINCES
import com.pikzu.core.designsystem.SuggestField
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.IconTile
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.TrustChip
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.network.Address
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.NewAddress
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.Quote
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.resolveMediaUrl
import com.pikzu.core.network.userMessage
import java.util.UUID
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

data class PaymentOption(val method: String, val label: String)

/** Wallets always; cash on delivery only when the order qualifies and the buyer has earned it (plan). */
fun paymentOptions(quote: Quote, buyerCodEligible: Boolean): List<PaymentOption> = buildList {
    add(PaymentOption("esewa", "eSewa"))
    add(PaymentOption("khalti", "Khalti"))
    // ConnectIPS is switched off for now (no merchant credentials); the API refuses it too.
    if (quote.codAvailable && buyerCodEligible) add(PaymentOption("cod", "Cash on delivery"))
}

data class CheckoutState(
    val loading: Boolean = true,
    val listing: ListingCard? = null,
    val addresses: List<Address> = emptyList(),
    val addressId: String? = null,
    val quote: Quote? = null,
    val codEligible: Boolean = false,
    val method: String = "esewa",
    val busy: Boolean = false,
    val error: String? = null,
)

class CheckoutViewModel(private val listingId: String, private val api: PikzuApi) : ViewModel() {
    var state by mutableStateOf(CheckoutState())
        private set
    var needsSignIn by mutableStateOf(false)
        private set

    /**
     * One key per distinct checkout (address, method, promo): a retried tap returns the same order
     * (API idempotency) and changing a choice is a new request, not a reused key.
     */
    private val orderKeys = mutableMapOf<String, String>()

    /** Promo code as typed, the one the current quote includes, and why the last one failed. */
    var promoInput by mutableStateOf("")
    var promoApplied by mutableStateOf<String?>(null)
        private set
    var promoError by mutableStateOf<String?>(null)
        private set

    fun applyPromo() {
        val addressId = state.addressId ?: return
        val code = promoInput.trim().takeIf { it.isNotEmpty() } ?: return
        promoError = null
        viewModelScope.launch {
            apiCall { api.quote(listingId, addressId, code) }
                .onSuccess {
                    promoApplied = code
                    state = state.copy(quote = it)
                }
                .onFailure { promoError = it.userMessage() }
        }
    }

    fun removePromo() {
        promoApplied = null
        promoInput = ""
        state.addressId?.let(::selectAddress)
    }

    init {
        viewModelScope.launch {
            apiCall {
                val me = api.me()
                val listing = api.listing(listingId)
                val addresses = api.addresses()
                state = state.copy(listing = listing, addresses = addresses, codEligible = me.buyer.codEligible, loading = false)
                (addresses.firstOrNull { it.isDefault } ?: addresses.firstOrNull())?.let { selectAddress(it.id) }
            }.onFailure(::fail)
        }
    }

    fun selectAddress(id: String) {
        state = state.copy(addressId = id, quote = null, error = null)
        viewModelScope.launch {
            apiCall { api.quote(listingId, id, promoApplied) }
                .onSuccess { quote ->
                    val method = state.method.takeIf { m -> paymentOptions(quote, state.codEligible).any { it.method == m } } ?: "esewa"
                    state = state.copy(quote = quote, method = method)
                }
                .onFailure(::fail)
        }
    }

    fun selectMethod(method: String) {
        state = state.copy(method = method)
    }

    /** Adds a new address, or replaces [id] in place; either way it's selected and re-quoted (the fee follows the place). */
    fun saveAddress(id: String?, address: NewAddress, onSaved: () -> Unit) = busy {
        val saved = if (id == null) api.addAddress(address) else api.updateAddress(id, address)
        val others = state.addresses.map { if (saved.isDefault && it.id != saved.id) it.copy(isDefault = false) else it }
        state = state.copy(addresses = if (id == null) others + saved else others.map { if (it.id == id) saved else it })
        selectAddress(saved.id)
        onSaved()
    }

    /**
     * Places the order, then opens the wallet inside the app; COD goes straight to the order. Leaving
     * the wallet without paying lands on the order (Finish paying / switch wallet / cancel).
     */
    fun placeOrder(onOrder: (String) -> Unit) = busy {
        val addressId = state.addressId ?: return@busy
        val key = orderKeys.getOrPut("$addressId|${state.method}|${promoApplied.orEmpty()}") { UUID.randomUUID().toString() }
        val order = api.placeOrder(listingId, addressId, state.method, key, promoApplied)
        if (state.method == "cod") {
            onOrder(order.id)
        } else {
            com.pikzu.core.designsystem.InAppPayment.open(resolveMediaUrl(api.pay(order.id, state.method).launchUrl)) { onOrder(order.id) }
        }
    }

    private fun busy(block: suspend () -> Unit) {
        state = state.copy(busy = true, error = null)
        viewModelScope.launch {
            apiCall { block() }.onFailure(::fail)
            state = state.copy(busy = false)
        }
    }

    private fun fail(error: Throwable) {
        if (error.needsSignIn()) needsSignIn = true
        state = state.copy(loading = false, error = error.userMessage())
    }
}

/** Wallet pages open in a Custom Tab; the API sends the browser back via pikzu://payment. */
fun openCustomTab(context: Context, url: String) {
    CustomTabsIntent.Builder().setShowTitle(true).build().launchUrl(context, url.toUri())
}

@Composable
fun CheckoutScreen(
    listingId: String,
    onSignIn: () -> Unit,
    onOrder: (orderId: String) -> Unit,
    onBack: () -> Unit = {},
    viewModel: CheckoutViewModel = koinViewModel(key = listingId) { parametersOf(listingId) },
) {
    val context = LocalContext.current
    val state = viewModel.state
    var addingAddress by remember { mutableStateOf(false) }
    var editingId by remember { mutableStateOf<String?>(null) }
    val listing = state.listing
    when {
        viewModel.needsSignIn -> Column(Modifier.fillMaxSize().statusBarsPadding().verticalScroll(rememberScrollState())) {
            BackButton(onBack)
            EmptyState(
                Icons.Rounded.Lock,
                "Sign in to buy",
                "Your payment is held by Pikzu until you confirm the item arrived as shown.",
                action = "Sign in",
                onAction = onSignIn,
            )
        }
        state.loading -> FormSkeleton()
        listing == null -> ScreenColumn(Modifier.statusBarsPadding()) { ErrorText(state.error) }
        else -> Box(Modifier.fillMaxSize()) {
            ScreenColumn(Modifier.statusBarsPadding()) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    BackButton(onBack)
                    Text("Checkout", style = MaterialTheme.typography.headlineMedium)
                }
                ItemSummary(listing)
                PromoCodeField(viewModel, listing.offers.map { it.code })

                StepTitle(1, "Deliver to")
                state.addresses.forEach { address ->
                    ChoiceCard(
                        selected = address.id == state.addressId,
                        title = "${address.recipientName} · ${address.phone}",
                        subtitle = "${address.tole}, ward ${address.ward}, ${address.municipality}, ${address.district} · near ${address.landmark}",
                        leading = { IconTile(Icons.Rounded.Home) },
                        onClick = { viewModel.selectAddress(address.id) },
                        trailing = {
                            IconButton(onClick = {
                                addingAddress = false
                                editingId = address.id
                            }) { Icon(Icons.Rounded.Edit, "Edit address") }
                        },
                    )
                }
                // "" = no form open, "new" = adding, otherwise the id being edited.
                val formKey = editingId ?: if (addingAddress || state.addresses.isEmpty()) "new" else ""
                AnimatedContent(formKey, label = "address") { key ->
                    val editing = state.addresses.firstOrNull { it.id == key }
                    if (key.isEmpty()) {
                        PikzuButton("Add another address", { addingAddress = true }, style = PikzuButtonStyle.Outline, icon = Icons.Rounded.Add)
                    } else {
                        PikzuCard {
                            AddressForm(
                                initial = editing,
                                busy = state.busy,
                                onCancel = if (state.addresses.isEmpty()) null else ({
                                    addingAddress = false
                                    editingId = null
                                }),
                            ) {
                                viewModel.saveAddress(editing?.id, it) {
                                    addingAddress = false
                                    editingId = null
                                }
                            }
                        }
                    }
                }

                state.quote?.let { quote ->
                    StepTitle(2, "Pay with")
                    paymentOptions(quote, state.codEligible).forEach { option ->
                        ChoiceCard(
                            selected = option.method == state.method,
                            title = option.label,
                            subtitle = METHOD_HINTS[option.method],
                            leading = { MethodBadge(option.method) },
                            onClick = { viewModel.selectMethod(option.method) },
                        )
                    }
                    if (quote.codAvailable && !state.codEligible) {
                        MutedText("Cash on delivery is paused on your account after refused deliveries. Pay by wallet; Pikzu still holds the money until delivery.")
                    }
                    PikzuCard {
                        Text("Summary", style = MaterialTheme.typography.titleMedium)
                        Line("Item", quote.itemPaisa)
                        Line("Pikzu Protection", quote.protectionFeePaisa)
                        Line("Delivery · ${quote.courier}, ~${quote.etaDays} days", quote.deliveryFeePaisa)
                        quote.promo?.let { p ->
                            if (p.fundedBy == "platform") Line("Promo ${p.code}", -p.discountPaisa)
                            else MutedText("Promo ${p.code}: ${formatNpr(p.discountPaisa)} off the item price")
                        }
                        HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                        Line("Total", quote.totalPaisa, bold = true)
                    }
                    TrustChip(text = "Held by Pikzu until you confirm the item")
                }
                ErrorText(state.error)
                Spacer(Modifier.height(72.dp))
            }

            // Sticky pay bar.
            Surface(
                color = MaterialTheme.colorScheme.surfaceContainerLowest,
                shadowElevation = 12.dp,
                shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
                modifier = Modifier.align(Alignment.BottomCenter).fillMaxWidth(),
            ) {
                Row(
                    Modifier.navigationBarsPadding().padding(horizontal = 20.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(14.dp),
                ) {
                    Column {
                        MutedText("Total")
                        Text(state.quote?.let { formatNpr(it.totalPaisa) } ?: "—", style = MaterialTheme.typography.titleLarge)
                    }
                    PikzuButton(
                        text = if (state.method == "cod") "Place order" else "Pay securely",
                        onClick = { viewModel.placeOrder(onOrder = onOrder) },
                        modifier = Modifier.weight(1f),
                        style = PikzuButtonStyle.Marigold,
                        enabled = state.quote != null,
                        loading = state.busy,
                        icon = Icons.Rounded.Lock,
                    )
                }
            }
        }
    }
}

private val METHOD_HINTS = mapOf(
    "esewa" to "Pay from your eSewa wallet",
    "khalti" to "Pay from your Khalti wallet",
    "connectips" to "Direct from your bank account",
    "cod" to "Check the item at your door, then pay",
)

/** The payment method's own logo (eSewa, Khalti) or icon (cash on delivery). */
@Composable
private fun MethodBadge(method: String) = PaymentLogo(method)

@Composable
private fun ItemSummary(listing: ListingCard) {
    PikzuCard {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            AsyncImage(
                listing.thumbUrl(240),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(64.dp).clip(RoundedCornerShape(16.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh),
            )
            Column(Modifier.weight(1f)) {
                Text(listing.title, style = MaterialTheme.typography.titleSmall, maxLines = 2)
                MutedText("@${listing.seller.handle}")
            }
            Text(formatNpr(listing.nowPaisa), style = MaterialTheme.typography.titleMedium)
        }
    }
}

@Composable
private fun StepTitle(number: Int, title: String) {
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        Box(Modifier.size(28.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary), contentAlignment = Alignment.Center) {
            Text(number.toString(), color = MaterialTheme.colorScheme.onPrimary, style = MaterialTheme.typography.labelLarge)
        }
        Text(title, style = MaterialTheme.typography.titleLarge)
    }
}

@Composable
private fun Line(label: String, paisa: Long, bold: Boolean = false) {
    val style = if (bold) MaterialTheme.typography.titleMedium else MaterialTheme.typography.bodyMedium
    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
        Text(label, style = style, modifier = Modifier.weight(1f), color = if (bold) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
        Text(formatNpr(paisa), style = style)
    }
}

/** Selectable card: ink border and a popping check when chosen. */
@Composable
private fun ChoiceCard(
    selected: Boolean,
    title: String,
    subtitle: String?,
    leading: @Composable () -> Unit,
    onClick: () -> Unit,
    trailing: (@Composable () -> Unit)? = null,
) {
    val border by animateColorAsState(if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant, label = "choice")
    Row(
        Modifier
            .fillMaxWidth()
            .clip(MaterialTheme.shapes.large)
            .background(MaterialTheme.colorScheme.surfaceContainerLowest)
            .border(if (selected) 2.dp else 1.dp, border, MaterialTheme.shapes.large)
            .selectable(selected = selected, onClick = onClick)
            .padding(14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        leading()
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            if (subtitle != null) MutedText(subtitle)
        }
        trailing?.invoke()
        AnimatedVisibility(selected, enter = scaleIn() + fadeIn(), exit = scaleOut() + fadeOut()) {
            Box(Modifier.size(26.dp).clip(CircleShape).background(MaterialTheme.colorScheme.primary), contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.Check, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onPrimary)
            }
        }
    }
}

/**
 * New or edited address. Province, then district from dropdowns (same Nepal data as the shop
 * location picker); municipality suggests the district's towns but takes any name.
 */
@Composable
private fun AddressForm(initial: Address?, busy: Boolean, onCancel: (() -> Unit)?, onSave: (NewAddress) -> Unit) {
    var name by remember { mutableStateOf(initial?.recipientName.orEmpty()) }
    var phone by remember { mutableStateOf(initial?.phone.orEmpty()) }
    var province by remember { mutableStateOf(initial?.province ?: 3) }
    var district by remember { mutableStateOf(initial?.district ?: "Kathmandu") }
    var municipality by remember { mutableStateOf(initial?.municipality ?: "Kathmandu Metropolitan City") }
    var ward by remember { mutableStateOf(initial?.ward?.toString().orEmpty()) }
    var tole by remember { mutableStateOf(initial?.tole.orEmpty()) }
    var landmark by remember { mutableStateOf(initial?.landmark.orEmpty()) }
    val numbers = KeyboardOptions(keyboardType = KeyboardType.Number)
    val place = NEPAL_PROVINCES.getOrNull(province - 1)
    val known = place?.districts.orEmpty()
    // An older hand-typed district outside the list stays selectable.
    val districts = if (district.isBlank() || district in known) known else listOf(district) + known
    val towns = place?.cities.orEmpty().filter { it.second == district }.map { it.first }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(if (initial == null) "New address" else "Edit address", style = MaterialTheme.typography.titleMedium)
        Field(name, { name = it }, "Recipient name")
        Field(phone, { phone = it.filter(Char::isDigit).take(10) }, "Mobile (98XXXXXXXX)", keyboard = numbers)
        DropdownField(
            "Province",
            place?.let { "$province · ${it.name}" }.orEmpty(),
            NEPAL_PROVINCES.mapIndexed { i, p -> "${i + 1}" to "${i + 1} · ${p.name}" },
        ) { picked ->
            if (picked.toInt() != province) {
                province = picked.toInt()
                district = ""
                municipality = ""
            }
        }
        DropdownField("District", district, districts.map { it to it }) { picked ->
            if (picked != district) {
                district = picked
                municipality = ""
            }
        }
        SuggestField("Municipality", municipality, towns, { municipality = it })
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Field(ward, { ward = it.filter(Char::isDigit).take(2) }, "Ward", Modifier.weight(1f), numbers)
            Field(tole, { tole = it }, "Tole / street", Modifier.weight(2f))
        }
        Field(landmark, { landmark = it }, "Landmark (e.g. opposite Bhatbhateni)")
        val valid = name.trim().length >= 2 && Regex("^9[678]\\d{8}$").matches(phone) &&
            province in 1..7 && (ward.toIntOrNull() ?: 0) in 1..35 &&
            district.trim().length >= 2 && municipality.trim().length >= 2 && tole.isNotBlank() && landmark.trim().length >= 3
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
            if (onCancel != null) TextButton(onClick = onCancel) { Text("Cancel") }
            PikzuButton(
                if (initial == null) "Save address" else "Save changes",
                enabled = valid,
                loading = busy,
                modifier = Modifier.weight(1f),
                onClick = {
                    onSave(
                        NewAddress(
                            label = initial?.label ?: "Home",
                            recipientName = name.trim(),
                            phone = phone,
                            province = province,
                            district = district.trim(),
                            municipality = municipality.trim(),
                            ward = ward.toInt(),
                            tole = tole.trim(),
                            landmark = landmark.trim(),
                            isDefault = initial?.isDefault ?: true,
                        ),
                    )
                },
            )
        }
    }
}

@Composable
private fun Field(
    value: String,
    onChange: (String) -> Unit,
    label: String,
    modifier: Modifier = Modifier,
    keyboard: KeyboardOptions = KeyboardOptions.Default,
) {
    OutlinedTextField(value, onChange, modifier.fillMaxWidth(), label = { Text(label) }, singleLine = true, keyboardOptions = keyboard, shape = MaterialTheme.shapes.medium)
}

/** Promo code from the seller: applied by re-quoting on the server, so the total is always real. */
@Composable
private fun PromoCodeField(viewModel: CheckoutViewModel, suggested: List<String> = emptyList()) {
    val applied = viewModel.promoApplied
    if (applied != null) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            Text("Promo $applied applied", style = MaterialTheme.typography.titleSmall, color = Pikzu.colors.protectedMoney, modifier = Modifier.weight(1f))
            TextButton(onClick = viewModel::removePromo) { Text("Remove") }
        }
        return
    }
    OutlinedTextField(
        viewModel.promoInput,
        { viewModel.promoInput = it.filter(Char::isLetterOrDigit).take(20).uppercase() },
        Modifier.fillMaxWidth(),
        label = { Text("Promo code") },
        singleLine = true,
        isError = viewModel.promoError != null,
        supportingText = viewModel.promoError?.let { { Text(it) } },
        trailingIcon = { TextButton(onClick = viewModel::applyPromo, enabled = viewModel.promoInput.length >= 3) { Text("Apply") } },
        shape = MaterialTheme.shapes.medium,
    )
    if (suggested.isNotEmpty()) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            suggested.forEach { code ->
                SuggestionChip(
                    onClick = {
                        viewModel.promoInput = code
                        viewModel.applyPromo()
                    },
                    label = { Text(code) },
                )
            }
        }
    }
}

