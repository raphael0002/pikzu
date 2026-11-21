package com.pikzu.feature.orders

import com.pikzu.core.designsystem.expressiveClickable
import androidx.compose.material.icons.rounded.Close
import com.pikzu.core.designsystem.ListRowsSkeleton
import com.pikzu.core.designsystem.FormSkeleton
import com.pikzu.core.designsystem.PikzuRefreshBox
import androidx.compose.foundation.layout.fillMaxSize
import com.pikzu.core.designsystem.BackButton
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.runtime.key
import androidx.compose.ui.text.style.TextOverflow
import com.pikzu.core.network.resolveMediaUrl
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.ui.layout.ContentScale
import coil3.compose.AsyncImage
import com.pikzu.core.network.OrderSummary
import com.pikzu.core.designsystem.rememberConfirmer
import android.app.Application
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ReceiptLong
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Inventory2
import androidx.compose.material.icons.rounded.LocalShipping
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.ShoppingBag
import androidx.compose.material.icons.rounded.Storefront
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.CircularWavyProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.scale
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.IconTile
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.PikzuTokens
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.SegmentedTabs
import com.pikzu.core.designsystem.StatCard
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.media.ClipRecorder
import com.pikzu.core.media.ClipUploads
import com.pikzu.core.network.OrderView
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.UploadSession
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.userMessage
import java.time.Instant
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

/** Buyer-facing wording for order states (same as apps/web/src/lib/order-states.ts). */
fun stateLabel(state: String, paymentMethod: String? = null): String = when (state) {
    "CREATED" -> if (paymentMethod == "cod") "Confirmed — pay on delivery" else "Waiting for payment"
    "PAYMENT_PENDING" -> "Waiting for payment"
    "PAID_HELD" -> "Paid — held safely"
    "READY_FOR_PICKUP" -> "Packed, awaiting pickup"
    "IN_TRANSIT" -> "On the way"
    "DELIVERED" -> "Delivered — check your item"
    "RELEASED" -> "Completed"
    "DISPUTED" -> "Claim under review"
    "REFUNDED" -> "Refunded"
    "CANCELLED" -> "Cancelled"
    else -> state
}

fun stateColor(state: String): Color = when (state) {
    "RELEASED", "PAID_HELD", "REFUNDED" -> PikzuTokens.Protected
    "DISPUTED", "CANCELLED" -> PikzuTokens.Danger
    else -> PikzuTokens.Progress
}

/** "13h 05m" until [until], or null once it has passed. */
fun timeLeft(until: String?, nowMs: Long = System.currentTimeMillis()): String? {
    val ms = (until ?: return null).let { Instant.parse(it).toEpochMilli() } - nowMs
    if (ms <= 0) return null
    return "${ms / 3_600_000}h ${(ms % 3_600_000 / 60_000).toString().padStart(2, '0')}m"
}

/** Sellers ship once money is held, or straight away for cash on delivery. */
fun canShip(state: String, paymentMethod: String) = state == "PAID_HELD" || (state == "CREATED" && paymentMethod == "cod")

fun canShip(order: OrderView) = canShip(order.state, order.paymentMethod)

fun canShip(order: OrderSummary) = canShip(order.state, order.paymentMethod)

/** Happy-path steps of an order, in order; the tracker lights them up. */
val ORDER_STEPS = listOf("Paid", "Packed", "Shipped", "Delivered", "Done")

/** Index of the last completed step in [ORDER_STEPS], -1 before payment, null off the happy path. */
fun progressStep(state: String, paymentMethod: String = "esewa"): Int? = when (state) {
    "CREATED" -> if (paymentMethod == "cod") 0 else -1
    "PAYMENT_PENDING" -> -1
    "PAID_HELD" -> 0
    "READY_FOR_PICKUP" -> 1
    "IN_TRANSIT" -> 2
    "DELIVERED" -> 3
    "RELEASED" -> 4
    else -> null
}

/** Orders still in flight (drives the "In progress" card). */
fun isOpen(state: String) = state !in setOf("RELEASED", "REFUNDED", "CANCELLED")

@Composable
private fun stateTint(state: String): Color = when (state) {
    "RELEASED", "PAID_HELD", "REFUNDED" -> Pikzu.colors.protectedMoney
    "DISPUTED", "CANCELLED" -> Pikzu.colors.danger
    else -> Pikzu.colors.progress
}

class OrdersViewModel(private val api: PikzuApi) : ViewModel() {
    var asSeller by mutableStateOf(false)
        private set
    var orders by mutableStateOf<List<OrderSummary>?>(null)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var needsSignIn by mutableStateOf(false)
        private set
    var unpaid by mutableStateOf<List<OrderSummary>>(emptyList())
        private set

    fun load(seller: Boolean = asSeller) {
        // Switching tabs clears the list; a refresh of the same tab keeps it on screen (no flash).
        if (seller != asSeller) orders = null
        asSeller = seller
        if (!seller) viewModelScope.launch { apiCall { api.unpaidOrders() }.onSuccess { unpaid = it } }
        viewModelScope.launch {
            apiCall { api.orders(seller) }
                .onSuccess {
                    orders = it
                    error = null
                    needsSignIn = false
                }
                .onFailure {
                    needsSignIn = it.needsSignIn()
                    error = it.userMessage()
                    orders = emptyList()
                }
        }
    }
}

@Composable
fun OrdersScreen(onOpen: (String) -> Unit, onSignIn: () -> Unit, onBack: (() -> Unit)? = null, viewModel: OrdersViewModel = koinViewModel()) {
    LaunchedEffect(Unit) { viewModel.load() }
    val orders = viewModel.orders
    var pulling by remember { mutableStateOf(false) }
    LaunchedEffect(orders) { pulling = false }
    PikzuRefreshBox(isRefreshing = pulling, onRefresh = { pulling = true; viewModel.load(viewModel.asSeller) }, modifier = Modifier.fillMaxSize()) {
    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            if (onBack != null) BackButton(onBack)
            PageHeader("Orders", subtitle = "Every payment held until delivery")
        }
        SegmentedTabs(listOf("Buying", "Selling"), if (viewModel.asSeller) 1 else 0, { viewModel.load(it == 1) }, Modifier.fillMaxWidth())

        if (orders != null && !viewModel.needsSignIn) {
            val open = orders.count { isOpen(it.state) }
            Row(Modifier.height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                if (viewModel.asSeller) {
                    StatCard("To ship", orders.count { canShip(it) }.toString(), Modifier.weight(1f), highlighted = orders.any { canShip(it) })
                    StatCard("Earned", formatNpr(orders.filter { it.state == "RELEASED" }.sumOf { it.itemPaisa }), Modifier.weight(1f))
                } else {
                    StatCard("In progress", open.toString(), Modifier.weight(1f), highlighted = open > 0)
                    StatCard("Completed", orders.count { it.state == "RELEASED" }.toString(), Modifier.weight(1f))
                }
            }
        }

        // Unpaid wallet checkouts: held for 30 minutes, not counted as orders.
        if (!viewModel.asSeller && viewModel.unpaid.isNotEmpty()) {
            PikzuCard {
                Text("Finish paying", style = MaterialTheme.typography.titleMedium)
                MutedText("These items are held for you for 30 minutes. Pay to send the order to the seller.")
                viewModel.unpaid.forEach { o ->
                    key(o.id) {
                        Row(
                            Modifier.fillMaxWidth().clip(RoundedCornerShape(16.dp)).expressiveClickable { onOpen(o.id) }.padding(vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            AsyncImage(
                                o.poster?.let(::resolveMediaUrl),
                                contentDescription = null,
                                contentScale = ContentScale.Crop,
                                modifier = Modifier.size(44.dp).clip(RoundedCornerShape(12.dp)).background(Pikzu.colors.marigold.copy(alpha = 0.25f)),
                            )
                            Column(Modifier.weight(1f)) {
                                Text(o.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                MutedText(formatNpr(o.totalPaisa))
                            }
                            Text("Pay now", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }
        }

        ErrorText(viewModel.error.takeUnless { viewModel.needsSignIn })
        when {
            viewModel.needsSignIn -> EmptyState(Icons.AutoMirrored.Rounded.ReceiptLong, "Sign in to see your orders", "Track deliveries and confirm what you received.", action = "Sign in", onAction = onSignIn)
            orders == null -> ListRowsSkeleton(thumb = 56.dp)
            orders.isEmpty() -> EmptyState(
                if (viewModel.asSeller) Icons.Rounded.Storefront else Icons.Rounded.ShoppingBag,
                if (viewModel.asSeller) "No sales yet" else "No orders yet",
                if (viewModel.asSeller) "List an item from the + button. Sales show up here to pack and ship." else "Buy something with Pikzu Protection and track it here.",
            )
            else -> orders.forEach { order -> key(order.id) { OrderCard(order, viewModel.asSeller) { onOpen(order.id) } } }
        }
    }
    }
}

@Composable
private fun OrderCard(order: OrderSummary, asSeller: Boolean, onClick: () -> Unit) {
    PikzuCard(onClick = onClick) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
            AsyncImage(
                order.poster?.let(::resolveMediaUrl),
                contentDescription = null,
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(56.dp).clip(RoundedCornerShape(16.dp)).background(Pikzu.colors.marigold.copy(alpha = 0.25f)),
            )
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    order.title + if (order.itemCount > 1) " + ${order.itemCount - 1} more" else "",
                    style = MaterialTheme.typography.titleSmall,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                MutedText(listOfNotNull("#${order.number}", order.counterpart ?: if (asSeller) "Sale" else null).joinToString(" · "))
            }
            Text(formatNpr(order.totalPaisa), style = MaterialTheme.typography.titleSmall)
        }
        Row(verticalAlignment = Alignment.CenterVertically) {
            Box(Modifier.size(8.dp).clip(CircleShape).background(stateTint(order.state)))
            Spacer(Modifier.width(8.dp))
            Text(
                if (asSeller && canShip(order)) "Ready to ship — book pickup" else stateLabel(order.state, order.paymentMethod),
                style = MaterialTheme.typography.labelLarge,
                color = stateTint(order.state),
                modifier = Modifier.weight(1f),
            )
            if (order.paymentMethod == "cod") MutedText("Cash on delivery")
        }
        progressStep(order.state, order.paymentMethod)?.let { MiniTrack(it) }
    }
}

/** Five pills, filled up to the reached step. */
@Composable
private fun MiniTrack(step: Int) {
    Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
        ORDER_STEPS.indices.forEach { i ->
            val color by animateColorAsState(
                if (i <= step) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                label = "track",
            )
            Box(Modifier.weight(1f).height(6.dp).clip(CircleShape).background(color))
        }
    }
}

// ---- order detail ---------------------------------------------------------------------------

class OrderViewModel(private val orderId: String, private val app: Application, private val api: PikzuApi) : AndroidViewModel(app) {
    var order by mutableStateOf<OrderView?>(null)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var disputeUpload by mutableStateOf<UploadSession?>(null)
        private set
    var disputeAssetId by mutableStateOf<String?>(null)
        private set

    init {
        refresh()
    }

    fun refresh() = act { order = api.order(orderId) }

    /** Unpaid wallet order: start (or restart) payment in the in-app wallet page. */
    fun pay(gateway: String) = act {
        com.pikzu.core.designsystem.InAppPayment.open(resolveMediaUrl(api.pay(orderId, gateway).launchUrl)) { refresh() }
    }

    fun cancel() = act {
        val seller = order?.viewer == "seller"
        api.cancelOrder(orderId, if (seller) "Cancelled by the seller" else "Cancelled by the buyer")
        order = api.order(orderId)
        com.pikzu.core.designsystem.Toasts.success("Order cancelled")
    }

    fun confirmReceipt() = act {
        api.confirmReceipt(orderId)
        order = api.order(orderId)
    }

    fun ship() = act {
        api.ship(orderId)
        order = api.order(orderId)
    }

    fun startDispute() = act { disputeUpload = api.createUpload("dispute_clip") }

    /** Evidence is uploaded as recorded (no re-encode): unboxing clips must stay uncut and untouched. */
    fun disputeRecorded(file: java.io.File) {
        val upload = disputeUpload ?: return
        ClipUploads.enqueue(app, upload.assetId, file)
        disputeAssetId = upload.assetId
        disputeUpload = null
    }

    fun submitDispute(description: String) {
        val assetId = disputeAssetId ?: return
        if (description.trim().length < 10) {
            error = "Describe the problem in a sentence or two"
            return
        }
        act {
            api.openDispute(orderId, description.trim(), assetId)
            disputeAssetId = null
            order = api.order(orderId)
        }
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

private val UNBOXING_PROMPTS = listOf(
    "Show the sealed package and its label",
    "Open it in one continuous take",
    "Show the item and the problem clearly",
)

private val STEP_ICONS = listOf(Icons.Rounded.Lock, Icons.Rounded.Inventory2, Icons.Rounded.LocalShipping, Icons.Rounded.ShoppingBag, Icons.Rounded.Check)

@Composable
fun OrderScreen(orderId: String, onBack: () -> Unit = {}, viewModel: OrderViewModel = koinViewModel(key = orderId) { parametersOf(orderId) }) {
    val upload = viewModel.disputeUpload
    if (upload != null) {
        ClipRecorder(upload.proofCode, UNBOXING_PROMPTS, minSec = 5, maxSec = 300, onRecorded = viewModel::disputeRecorded)
        return
    }
    val order = viewModel.order
    if (order == null) {
        if (viewModel.error != null) {
            ScreenColumn(Modifier.statusBarsPadding()) {
                ErrorText(viewModel.error)
                PikzuButton("Try again", viewModel::refresh)
            }
        } else {
            FormSkeleton()
        }
        return
    }
    var now by remember { mutableLongStateOf(System.currentTimeMillis()) }
    LaunchedEffect(order.releaseAt) {
        while (order.releaseAt != null) {
            delay(30_000)
            now = System.currentTimeMillis()
        }
    }

    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            Column(Modifier.weight(1f)) {
                Text("Order #${order.number}", style = MaterialTheme.typography.titleLarge)
                MutedText("from @${order.seller.handle}")
            }
        }

        val confirm = rememberConfirmer()

        // Status hero.
        PikzuCard {
            Text(stateLabel(order.state, order.paymentMethod), style = MaterialTheme.typography.headlineSmall, color = stateTint(order.state))
            Text(order.items.joinToString { it.title }, style = MaterialTheme.typography.titleMedium)
            progressStep(order.state, order.paymentMethod)?.let { Tracker(it, cod = order.paymentMethod == "cod") }
            order.dispute?.let { MutedText("Claim ${it.status.replace('_', ' ')}. Support replies within 48 hours.") }
        }

        if (order.state == "DELIVERED") {
            val left = timeLeft(order.releaseAt, now)
            PikzuCard {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    CircularWavyProgressIndicator(Modifier.size(52.dp), color = Pikzu.colors.progress)
                    Column(Modifier.weight(1f)) {
                        Text(left?.let { "$it to check your item" } ?: "Check window ending", style = MaterialTheme.typography.titleSmall)
                        MutedText("If you don't confirm or claim, payment goes to the seller automatically.")
                    }
                }
                PikzuButton(
                    "Item is as shown — release payment",
                    {
                        confirm.ask(
                            "Release payment to the seller?",
                            "Only confirm once you've checked the item matches the clip. After this you can't open a claim, and the seller is paid.",
                            "Yes, release payment",
                            danger = true,
                            icon = Icons.Rounded.Check,
                            action = viewModel::confirmReceipt,
                        )
                    },
                    loading = viewModel.busy,
                    icon = Icons.Rounded.Check,
                )
                if (viewModel.disputeAssetId == null) {
                    PikzuButton("Something's wrong — record unboxing", viewModel::startDispute, style = PikzuButtonStyle.Outline, enabled = !viewModel.busy, icon = Icons.Rounded.Videocam)
                }
            }
        }
        if (viewModel.disputeAssetId != null) DisputeForm(viewModel)
        val buyer = order.viewer == "buyer"
        val online = order.paymentMethod != "cod"
        if (buyer && online && order.state in setOf("CREATED", "PAYMENT_PENDING")) {
            PikzuCard {
                Text("Finish paying", style = MaterialTheme.typography.titleMedium)
                MutedText("Pay to send this order to the seller. Pikzu holds the money until you confirm the item.")
                listOf("esewa" to "Pay with eSewa", "khalti" to "Pay with Khalti").forEach { (gateway, label) ->
                    PikzuButton(
                        label,
                        { viewModel.pay(gateway) },
                        style = if (gateway == order.paymentMethod) PikzuButtonStyle.Marigold else PikzuButtonStyle.Tonal,
                        loading = viewModel.busy && gateway == order.paymentMethod,
                        enabled = !viewModel.busy,
                    )
                }
            }
        }
        // Same rules as the web (order state machine): buyer before shipping, seller before pickup.
        val cancellable = if (buyer) {
            order.state == "CREATED" || (order.state == "PAYMENT_PENDING" && online) || (order.state == "READY_FOR_PICKUP" && !online)
        } else {
            (order.state == "PAID_HELD" && online) || order.state == "READY_FOR_PICKUP" || (order.state == "CREATED" && !online)
        }
        if (cancellable) {
            PikzuButton(
                "Cancel order",
                {
                    confirm.ask(
                        "Cancel this order?",
                        if (buyer && online && order.state != "PAID_HELD") "Nothing has been paid yet. The item goes back on sale." else "The item goes back on sale and any payment is refunded in full.",
                        "Cancel order",
                        danger = true,
                        icon = Icons.Rounded.Close,
                        action = viewModel::cancel,
                    )
                },
                style = PikzuButtonStyle.Outline,
                enabled = !viewModel.busy,
                icon = Icons.Rounded.Close,
            )
        }
        if (order.viewer == "seller" && canShip(order)) {
            PikzuCard {
                Text("Ready to ship", style = MaterialTheme.typography.titleMedium)
                MutedText("Pack the item exactly as shown in your clip. The courier picks it up from your address.")
                PikzuButton(
                    "Book pickup",
                    {
                        confirm.ask(
                            "Book the courier pickup?",
                            "The courier will come to your pickup address. Have the item packed exactly as shown in your clip.",
                            "Book pickup",
                            icon = Icons.Rounded.LocalShipping,
                            action = viewModel::ship,
                        )
                    },
                    style = PikzuButtonStyle.Marigold,
                    loading = viewModel.busy,
                    icon = Icons.Rounded.LocalShipping,
                )
            }
        }
        ErrorText(viewModel.error)
        confirm.Host()

        PikzuCard {
            Text("Payment", style = MaterialTheme.typography.titleMedium)
            Line("Item", formatNpr(order.itemPaisa))
            Line("Pikzu Protection", formatNpr(order.protectionFeePaisa))
            Line("Delivery", formatNpr(order.deliveryFeePaisa))
            HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
            Line("Total · ${if (order.paymentMethod == "cod") "cash on delivery" else order.paymentMethod}", formatNpr(order.totalPaisa), bold = true)
        }

        if (order.timeline.isNotEmpty()) {
            PikzuCard {
                Text("History", style = MaterialTheme.typography.titleMedium)
                order.timeline.forEach { entry ->
                    Row {
                        Text(stateLabel(entry.to, order.paymentMethod), Modifier.weight(1f), style = MaterialTheme.typography.bodyMedium)
                        MutedText(entry.at.take(16).replace('T', ' '))
                    }
                }
            }
        }
    }
}

@Composable
private fun Line(label: String, value: String, bold: Boolean = false) {
    Row {
        Text(label, Modifier.weight(1f), style = if (bold) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium)
        Text(value, style = if (bold) MaterialTheme.typography.titleSmall else MaterialTheme.typography.bodyMedium)
    }
}

/** Step icons on a rail; reached steps are ink, the current one pulses in Marigold. */
@Composable
private fun Tracker(step: Int, cod: Boolean = false) {
    val pulse by rememberInfiniteTransition(label = "pulse").animateFloat(1f, 1.12f, infiniteRepeatable(tween(900), RepeatMode.Reverse), label = "pulseScale")
    Row(verticalAlignment = Alignment.Top) {
        ORDER_STEPS.forEachIndexed { i, label ->
            Column(Modifier.weight(1f), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                val current = i == step + 1
                val (container, tint) = when {
                    i <= step -> MaterialTheme.colorScheme.primary to MaterialTheme.colorScheme.onPrimary
                    current -> Pikzu.colors.marigold to Pikzu.colors.onMarigold
                    else -> MaterialTheme.colorScheme.surfaceContainerHigh to MaterialTheme.colorScheme.onSurfaceVariant
                }
                Box(
                    Modifier.size(40.dp).then(if (current) Modifier.scale(pulse) else Modifier).clip(CircleShape).background(container),
                    contentAlignment = Alignment.Center,
                ) { Icon(STEP_ICONS[i], null, Modifier.size(20.dp), tint = tint) }
                // Cash on delivery: the first step is the order being confirmed, not paid.
                Text(if (cod && i == 0) "Confirmed" else label, style = MaterialTheme.typography.labelSmall, color = if (i <= step) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
    }
}

@Composable
private fun DisputeForm(viewModel: OrderViewModel) {
    var description by remember { mutableStateOf("") }
    PikzuCard {
        Text("Unboxing clip recorded", style = MaterialTheme.typography.titleMedium, color = Pikzu.colors.protectedMoney)
        MutedText("It uploads in the background. Tell us what's wrong:")
        OutlinedTextField(
            description,
            { description = it.take(1000) },
            label = { Text("What's wrong with the item?") },
            minLines = 3,
            shape = MaterialTheme.shapes.medium,
            modifier = Modifier.fillMaxWidth(),
        )
        val confirm = rememberConfirmer()
        PikzuButton(
            "Open claim",
            {
                confirm.ask(
                    "Open a claim?",
                    "Payment stays on hold while Pikzu reviews your unboxing video. Support replies within 48 hours.",
                    "Open claim",
                    danger = true,
                    action = { viewModel.submitDispute(description) },
                )
            },
            loading = viewModel.busy,
        )
        confirm.Host()
    }
}
