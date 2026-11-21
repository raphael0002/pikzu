package com.pikzu.app

import com.pikzu.core.designsystem.DropdownField
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.designsystem.CropSpec
import coil3.compose.AsyncImage
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.layout.ContentScale
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material.icons.rounded.AddPhotoAlternate
import androidx.compose.material.icons.rounded.Close
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.clickable
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.SupportAgent
import androidx.compose.material3.Icon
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
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.ListRowsSkeleton
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.SupportTicket
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.userMessage
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter

/** Ticket topics (keys match the API) with plain labels. */
val TICKET_TOPICS = listOf(
    "order" to "An order",
    "delivery" to "Delivery",
    "payment" to "Payment or refund",
    "listing" to "Selling",
    "account" to "My account",
    "safety" to "Safety or scam",
    "complaint" to "Formal complaint",
    "other" to "Something else",
)

fun ticketStatusLabel(status: String): String = when (status) {
    "open" -> "With our team"
    "waiting_on_user" -> "Reply needed"
    "resolved" -> "Resolved"
    else -> "Closed"
}

private val SHORT_TIME = DateTimeFormatter.ofPattern("d MMM, HH:mm").withZone(ZoneId.systemDefault())
private fun shortTime(iso: String) = runCatching { SHORT_TIME.format(Instant.parse(iso)) }.getOrDefault("")

class HelpDeskViewModel(private val api: PikzuApi) : ViewModel() {
    var tickets by mutableStateOf<List<SupportTicket>?>(null)
        private set
    var open by mutableStateOf<SupportTicket?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var error by mutableStateOf<String?>(null)
        private set

    /** Photos for the ticket or reply being written: uploaded to Cloudinary as they're picked. */
    val attachments = mutableStateListOf<String>()
    var uploading by mutableIntStateOf(0)
        private set

    fun addPhoto(bytes: ByteArray) {
        if (attachments.size + uploading >= MAX_ATTACHMENTS) return
        uploading++
        viewModelScope.launch {
            apiCall { api.uploadPhoto(bytes, "support") }
                .onSuccess { attachments += it }
                .onFailure { error = it.userMessage() }
            uploading--
        }
    }

    fun removePhoto(url: String) {
        attachments -= url
    }

    fun clearPhotos() = attachments.clear()

    fun load() = viewModelScope.launch {
        apiCall { api.supportTickets() }.onSuccess { tickets = it }.onFailure { error = it.userMessage() }
    }

    fun show(id: String?) = viewModelScope.launch {
        if (id == null) {
            open = null
            return@launch
        }
        apiCall { api.supportTicket(id) }.onSuccess { open = it }.onFailure { error = it.userMessage() }
    }

    fun create(topic: String, subject: String, body: String, done: () -> Unit) = act {
        open = api.openSupportTicket(topic, subject.trim(), body.trim(), attachments.toList())
        attachments.clear()
        load()
        done()
    }

    fun reply(body: String, done: () -> Unit) = act {
        val id = open?.id ?: return@act
        open = api.replySupportTicket(id, body.trim(), attachments.toList())
        attachments.clear()
        load()
        done()
    }

    private fun act(block: suspend () -> Unit) = viewModelScope.launch {
        busy = true
        error = null
        apiCall { block() }.onFailure { error = it.userMessage() }
        busy = false
    }
}

/** Help desk: answers, the customer's tickets, a short new-ticket form, and each thread. */
@Composable
fun HelpDeskScreen(onBack: () -> Unit, openTicket: String? = null, viewModel: HelpDeskViewModel = koinViewModel()) {
    LaunchedEffect(Unit) {
        viewModel.load()
        if (openTicket != null) viewModel.show(openTicket)
    }
    var composing by remember { mutableStateOf(false) }
    val thread = viewModel.open
    if (thread != null) {
        TicketThread(thread, viewModel, onBack = { viewModel.show(null) })
        return
    }
    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            PageHeader("Help desk", subtitle = "A real person, usually within a day")
        }
        if (composing) {
            NewTicketCard(viewModel, onCancel = { composing = false }, onDone = { composing = false })
        } else {
            PikzuButton("New ticket", { composing = true }, icon = Icons.Rounded.Add, style = PikzuButtonStyle.Marigold)
        }
        ErrorText(viewModel.error)
        val list = viewModel.tickets
        when {
            list == null -> ListRowsSkeleton(rows = 3)
            list.isEmpty() && !composing -> EmptyState(
                Icons.Rounded.SupportAgent,
                "No tickets yet",
                "Tell us about an order, a payment, your account or anything else. We reply here and by email.",
            )
            else -> list.forEach { t ->
                PikzuCard(onClick = { viewModel.show(t.id) }) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        Column(Modifier.weight(1f)) {
                            Text(t.subject, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            MutedText("#${t.number} · ${shortTime(t.lastMessageAt)}")
                        }
                        StatusPill(t.status)
                    }
                }
            }
        }
    }
}

@Composable
private fun StatusPill(status: String) {
    val color = when (status) {
        "waiting_on_user" -> Pikzu.colors.progress
        "resolved" -> Pikzu.colors.protectedMoney
        "open" -> MaterialTheme.colorScheme.primary
        else -> MaterialTheme.colorScheme.onSurfaceVariant
    }
    Text(
        ticketStatusLabel(status),
        Modifier.clip(MaterialTheme.shapes.extraLarge).background(color.copy(alpha = 0.15f)).padding(horizontal = 10.dp, vertical = 4.dp),
        color = color,
        style = MaterialTheme.typography.labelMedium,
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun NewTicketCard(viewModel: HelpDeskViewModel, onCancel: () -> Unit, onDone: () -> Unit) {
    var topic by remember { mutableStateOf("order") }
    var subject by remember { mutableStateOf("") }
    var body by remember { mutableStateOf("") }
    PikzuCard {
        Text("New ticket", style = MaterialTheme.typography.titleMedium)
        DropdownField(
            "What is it about?",
            TICKET_TOPICS.first { it.first == topic }.second,
            TICKET_TOPICS,
        ) { topic = it }
        if (topic == "complaint") MutedText("Formal complaints get a written answer within 15 days, as the law requires.")
        OutlinedTextField(subject, { subject = it.take(120) }, Modifier.fillMaxWidth(), label = { Text("Subject") }, singleLine = true)
        OutlinedTextField(
            body,
            { body = it.take(4000) },
            Modifier.fillMaxWidth(),
            label = { Text("Tell us what happened") },
            placeholder = { Text("Order number, what you expected, what happened instead") },
            minLines = 4,
        )
        AttachPhotos(viewModel)
        Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            PikzuButton("Cancel", {
                viewModel.clearPhotos()
                onCancel()
            }, Modifier.weight(1f), style = PikzuButtonStyle.Tonal)
            PikzuButton(
                "Send",
                { viewModel.create(topic, subject, body, onDone) },
                Modifier.weight(1f),
                enabled = subject.trim().length >= 3 && body.trim().length >= 2 && viewModel.uploading == 0 && !viewModel.busy,
                loading = viewModel.busy,
            )
        }
    }
}

@Composable
private fun TicketThread(t: SupportTicket, viewModel: HelpDeskViewModel, onBack: () -> Unit) {
    var reply by remember { mutableStateOf("") }
    ScreenColumn(Modifier.statusBarsPadding()) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            Column(Modifier.weight(1f)) {
                Text(t.subject, style = MaterialTheme.typography.titleLarge, maxLines = 2, overflow = TextOverflow.Ellipsis)
                MutedText("#${t.number} · ${ticketStatusLabel(t.status)}")
            }
        }
        t.messages.forEach { m ->
            val mine = !m.fromStaff
            Box(Modifier.fillMaxWidth(), contentAlignment = if (mine) Alignment.CenterEnd else Alignment.CenterStart) {
                Column(
                    Modifier.widthIn(max = 320.dp).clip(MaterialTheme.shapes.large)
                        .background(if (mine) Color(0xFF5B4BD6) else MaterialTheme.colorScheme.surfaceContainerHigh)
                        .padding(horizontal = 14.dp, vertical = 10.dp),
                ) {
                    Text(
                        if (mine) "You · ${shortTime(m.createdAt)}" else "Pikzu Support · ${shortTime(m.createdAt)}",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (mine) Color.White.copy(alpha = 0.75f) else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(m.body, color = if (mine) Color.White else MaterialTheme.colorScheme.onSurface)
                    if (m.attachments.isNotEmpty()) {
                        Spacer(Modifier.height(8.dp))
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                            m.attachments.forEach { url -> AttachmentThumb(url, size = 96.dp) }
                        }
                    }
                }
            }
        }
        ErrorText(viewModel.error)
        if (t.status == "closed") {
            MutedText("This ticket is closed. Open a new one if you need more help.")
        } else {
            Column(
                Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large)
                    .border(1.dp, MaterialTheme.colorScheme.outlineVariant, MaterialTheme.shapes.large).padding(12.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                OutlinedTextField(reply, { reply = it.take(4000) }, Modifier.fillMaxWidth(), placeholder = { Text("Write a reply") }, minLines = 2)
                AttachPhotos(viewModel)
                PikzuButton(
                    "Send reply",
                    { viewModel.reply(reply) { reply = "" } },
                    enabled = reply.trim().length >= 2 && viewModel.uploading == 0 && !viewModel.busy,
                    loading = viewModel.busy,
                )
            }
        }
    }
}

private const val MAX_ATTACHMENTS = 4

/** Up to four photos (screenshots, receipts, the item): picked, uploaded, removable. */
@Composable
private fun AttachPhotos(viewModel: HelpDeskViewModel) {
    var problem by remember { mutableStateOf<String?>(null) }
    val pick = rememberPhotoPicker(
        CropSpec.Whole,
        maxItems = MAX_ATTACHMENTS,
        onPhoto = { problem = null; viewModel.addPhoto(it) },
        onError = { problem = it },
    )
    val count = viewModel.attachments.size + viewModel.uploading
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (count > 0) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                viewModel.attachments.forEach { url ->
                    Box {
                        AttachmentThumb(url, size = 72.dp)
                        Box(
                            Modifier.align(Alignment.TopEnd).padding(4.dp).size(24.dp).clip(CircleShape)
                                .background(Color.Black.copy(alpha = 0.6f)).clickable { viewModel.removePhoto(url) },
                            contentAlignment = Alignment.Center,
                        ) { Icon(Icons.Rounded.Close, "Remove photo", tint = Color.White, modifier = Modifier.size(16.dp)) }
                    }
                }
                repeat(viewModel.uploading) {
                    Box(
                        Modifier.size(72.dp).clip(MaterialTheme.shapes.medium).background(MaterialTheme.colorScheme.surfaceContainerHigh),
                        contentAlignment = Alignment.Center,
                    ) { CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp) }
                }
            }
        }
        if (count < MAX_ATTACHMENTS) {
            PikzuButton(
                if (count == 0) "Add photos" else "Add another photo",
                pick,
                style = PikzuButtonStyle.Tonal,
                icon = Icons.Rounded.AddPhotoAlternate,
            )
        }
        MutedText("Screenshots or photos help us sort it faster. Up to $MAX_ATTACHMENTS.")
        problem?.let { ErrorText(it) }
    }
}

@Composable
private fun AttachmentThumb(url: String, size: Dp) {
    val uri = LocalUriHandler.current
    AsyncImage(
        model = url,
        contentDescription = "Attached photo",
        contentScale = ContentScale.Crop,
        modifier = Modifier.size(size).clip(MaterialTheme.shapes.medium).clickable { uri.openUri(url) },
    )
}
