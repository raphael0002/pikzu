package com.pikzu.feature.chat

import androidx.compose.animation.AnimatedContent
import com.pikzu.core.designsystem.ListRowsSkeleton
import com.pikzu.core.designsystem.ThreadSkeleton
import com.pikzu.core.designsystem.PikzuRefreshBox
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.Spacer
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.DropdownMenu
import androidx.compose.material.icons.rounded.Block
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.DeleteOutline
import androidx.compose.material.icons.rounded.NotificationsActive
import androidx.compose.material.icons.rounded.NotificationsOff
import androidx.compose.material.icons.rounded.Unarchive
import androidx.compose.material.icons.rounded.Archive
import androidx.compose.material.icons.rounded.MoreVert
import androidx.compose.material.icons.rounded.Sell
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material3.CircularProgressIndicator
import com.pikzu.core.network.cldSized
import com.pikzu.core.designsystem.PhotoViewer
import com.pikzu.core.designsystem.CropSpec
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.SearchField
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.material3.RadioButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.foundation.layout.heightIn
import androidx.compose.material3.ListItemDefaults
import androidx.compose.material3.ListItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ModalBottomSheet
import com.pikzu.core.network.BuildConfig
import com.pikzu.core.network.thumbUrl
import com.pikzu.core.network.shareLink
import com.pikzu.core.network.ListingCard
import androidx.compose.runtime.mutableStateMapOf
import androidx.compose.material.icons.rounded.AddCircleOutline
import com.pikzu.core.designsystem.rememberConfirmer
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.Send
import androidx.compose.material.icons.rounded.ChatBubbleOutline
import androidx.compose.material.icons.rounded.Done
import androidx.compose.material.icons.rounded.DoneAll
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.LocalOffer
import androidx.compose.material.icons.rounded.Schedule
import androidx.compose.material.icons.rounded.Shield
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.AssistChip
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.SmallFloatingActionButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.KeyboardCapitalization
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.ViewModel
import androidx.lifecycle.compose.LifecycleEventEffect
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.lifecycle.repeatOnLifecycle
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.Avatar
import com.pikzu.core.designsystem.ChipRow
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.FloatingNavClearance
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PageHeader
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuTokens
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.network.ChatEvent
import com.pikzu.core.network.ConversationSummary
import com.pikzu.core.network.Message
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.PikzuJson
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.resolveMediaUrl
import com.pikzu.core.network.userMessage
import java.time.Instant
import java.util.UUID
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

private fun ConversationSummary.who() = counterpart.handle?.let { "@$it" } ?: counterpart.name

/** "at" from a read / delivered event payload. */
private fun ChatEvent.at(): String? = ((payload as? JsonObject)?.get("at") as? JsonPrimitive)?.contentOrNull

/** Inbox row time: clock today, "Yesterday", weekday this week, else "12 Nov" (Kathmandu). */
fun inboxTime(iso: String, now: Instant = Instant.now()): String {
    val label = dayLabel(iso, now)
    return when {
        label == "Today" -> clockTime(iso)
        label == "Yesterday" -> label
        else -> label.substringAfter(", ")
    }
}

// ---- inbox ------------------------------------------------------------------------------------

private val INBOX_FILTERS = listOf("all" to "All", "unread" to "Unread", "buyer" to "Buying", "seller" to "Selling", "archived" to "Archived")

class InboxViewModel(private val api: PikzuApi, private val live: ChatLive) : ViewModel() {
    var conversations by mutableStateOf<List<ConversationSummary>?>(null)
        private set
    var needsSignIn by mutableStateOf(false)
        private set
    var refreshing by mutableStateOf(false)
        private set
    var filter by mutableStateOf("all")
    var myId by mutableStateOf<String?>(null)
        private set

    init {
        // Any live chat event can change order, previews, ticks or unread counts: reload quietly.
        viewModelScope.launch { live.events.collect { if (it.type != "typing") load() } }
    }

    fun load(pull: Boolean = false) {
        if (pull) refreshing = true
        viewModelScope.launch {
            if (myId == null) apiCall { api.me() }.onSuccess { myId = it.id }
            apiCall { api.conversations(archived = filter == "archived") }
                .onSuccess {
                    conversations = it.sortedByDescending { c -> c.lastMessageAt ?: c.lastMessage?.createdAt.orEmpty() }
                    needsSignIn = false
                    live.refreshUnread()
                }
                .onFailure {
                    needsSignIn = it.needsSignIn()
                    if (conversations == null || needsSignIn) conversations = emptyList()
                }
            refreshing = false
        }
    }
}

@Composable
fun InboxScreen(onOpen: (String) -> Unit, onSignIn: () -> Unit, refreshSignal: Int = 0, viewModel: InboxViewModel = koinViewModel()) {
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.load() }
    val conversations = viewModel.conversations
    val shown = conversations.orEmpty().filter {
        when (viewModel.filter) {
            "unread" -> it.unreadCount > 0
            "buyer", "seller" -> it.role == viewModel.filter
            else -> true
        }
    }
    PikzuRefreshBox(refreshSignal = refreshSignal, 
        isRefreshing = viewModel.refreshing,
        onRefresh = { viewModel.load(pull = true) },
        modifier = Modifier.fillMaxSize().statusBarsPadding(),
    ) {
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(top = 8.dp, bottom = FloatingNavClearance),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            item(key = "header") {
                PageHeader("Inbox", Modifier.padding(horizontal = 20.dp), subtitle = "Chats about items, with receipts")
            }
            when {
                viewModel.needsSignIn -> item(key = "signin") {
                    EmptyState(Icons.Rounded.ChatBubbleOutline, "Sign in to chat", "Ask about size, flaws or delivery — sellers usually reply within the hour.", action = "Sign in", onAction = onSignIn)
                }
                conversations == null -> item(key = "loading") { ListRowsSkeleton(modifier = Modifier.padding(horizontal = 20.dp)) }
                conversations.isEmpty() -> item(key = "empty") {
                    EmptyState(Icons.Rounded.ChatBubbleOutline, "No conversations yet", "Tap Ask on any clip to message the seller. Offers and replies land here.")
                }
                else -> {
                    item(key = "filters") {
                        ChipRow(INBOX_FILTERS, viewModel.filter, {
                            val reload = (it == "archived") != (viewModel.filter == "archived")
                            viewModel.filter = it
                            if (reload) viewModel.load()
                        }, Modifier.padding(top = 8.dp, bottom = 6.dp))
                    }
                    if (shown.isEmpty()) {
                        item(key = "none") { MutedText("Nothing here.", Modifier.padding(horizontal = 20.dp, vertical = 24.dp)) }
                    }
                    items(shown, key = { it.id }) { c ->
                        ConversationRow(c, viewModel.myId, Modifier.animateItem()) { onOpen(c.id) }
                    }
                }
            }
        }
    }
}

@Composable
private fun ConversationRow(c: ConversationSummary, myId: String?, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val unread = c.unreadCount > 0
    Row(
        modifier
            .fillMaxWidth()
            .expressiveClickable(onClick = onClick)
            .padding(horizontal = 20.dp, vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Box {
            Avatar(c.counterpart.name, size = 54.dp, ring = c.role == "buyer")
            val poster = c.listing.poster?.let(::resolveMediaUrl)
            if (poster != null) {
                AsyncImage(
                    poster,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier
                        .align(Alignment.BottomEnd)
                        .size(24.dp)
                        .clip(RoundedCornerShape(7.dp))
                        .background(MaterialTheme.colorScheme.background)
                        .padding(1.5.dp)
                        .clip(RoundedCornerShape(6.dp)),
                )
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(
                    c.who(),
                    style = MaterialTheme.typography.titleSmall,
                    fontWeight = if (unread) FontWeight.ExtraBold else FontWeight.SemiBold,
                    modifier = Modifier.weight(1f),
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
                val at = c.lastMessage?.createdAt
                if (at != null) {
                    Text(
                        inboxTime(at),
                        style = MaterialTheme.typography.labelMedium,
                        color = if (unread) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Text(
                listOfNotNull(c.listing.title, c.listing.pricePaisa?.let(::formatNpr)).joinToString(" · "),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.secondary,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                val last = c.lastMessage
                val mine = last != null && last.senderUserId != null && last.senderUserId == myId
                if (mine) {
                    val tick = tickFor(
                        Message(id = last.id.orEmpty(), senderUserId = myId.orEmpty(), kind = last.kind, body = last.body, createdAt = last.createdAt),
                        c.counterpartReadAt,
                        c.counterpartDeliveredAt,
                    )
                    TickIcon(tick, MaterialTheme.colorScheme.onSurfaceVariant, Modifier.size(16.dp))
                }
                // A message that is just a shared listing reads as such, not as a long URL.
                val body = last?.let {
                    when {
                        it.body.isBlank() && it.attachments.isNotEmpty() -> if (it.attachments.size > 1) "Photos" else "Photo"
                        isOnlyLink(it.body, BuildConfig.WEB_URL) -> "Shared an item"
                        else -> it.body
                    }
                }
                Text(
                    when {
                        last == null -> "Say hello"
                        mine -> "You: $body"
                        else -> body.orEmpty()
                    },
                    style = MaterialTheme.typography.bodyMedium,
                    color = if (unread) MaterialTheme.colorScheme.onSurface else MaterialTheme.colorScheme.onSurfaceVariant,
                    fontWeight = if (unread) FontWeight.SemiBold else FontWeight.Normal,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (unread) {
                    Text(
                        if (c.unreadCount > 99) "99+" else c.unreadCount.toString(),
                        color = Pikzu.colors.onMarigold,
                        style = MaterialTheme.typography.labelSmall,
                        modifier = Modifier
                            .clip(CircleShape)
                            .background(Pikzu.colors.marigold)
                            .padding(horizontal = 7.dp, vertical = 2.dp)
                            .semantics { contentDescription = "${c.unreadCount} unread" },
                    )
                }
            }
        }
    }
}

// ---- thread -----------------------------------------------------------------------------------

class ThreadViewModel(
    private val conversationId: String,
    private val api: PikzuApi,
    private val live: ChatLive,
) : ViewModel() {
    var myId by mutableStateOf<String?>(null)
        private set
    var summary by mutableStateOf<ConversationSummary?>(null)
        private set
    var messages by mutableStateOf<List<Message>?>(null)
        private set
    var readAt by mutableStateOf<String?>(null)
        private set
    /** The other side is typing (cleared a few seconds after their last keystroke signal). */
    var otherTyping by mutableStateOf(false)
        private set
    private var typingTimeout: kotlinx.coroutines.Job? = null
    private var lastTypingSentAt = 0L

    /** Called as the user types: tells the other side at most every 3 s. */
    fun onTyping() {
        val now = System.currentTimeMillis()
        if (now - lastTypingSentAt < 3_000) return
        lastTypingSentAt = now
        viewModelScope.launch { apiCall { api.typing(conversationId) } }
    }
    var deliveredAt by mutableStateOf<String?>(null)
        private set
    var failed by mutableStateOf(emptySet<String>())
        private set
    var notice by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    /** Listing cards for shared links, by "handle/slug" (null while loading or if it's gone). */
    val previews = mutableStateMapOf<String, ListingCard?>()
    private val requested = HashSet<String>()

    /** Items to share from the composer, grouped: this chat's item, my listings, my saved items. */
    var shareables by mutableStateOf<ShareGroups?>(null)
        private set

    private var older: String? = null
    private var loadingOlder = false
    private var lastReadSent: String? = null

    /** True while the thread is on screen: incoming messages are read immediately. */
    var visible = false
        set(value) {
            field = value
            if (value) markRead()
        }

    init {
        viewModelScope.launch { refresh() }
        viewModelScope.launch { live.events.collect(::onEvent) }
    }

    /** Chat actions for my side only; [done] runs after the server agrees. */
    fun setArchived(on: Boolean, done: () -> Unit = {}) = chatAction({ api.chatSettings(conversationId, archived = on) }) {
        summary = summary?.copy(archived = on)
        done()
    }

    fun setMuted(on: Boolean) = chatAction({ api.chatSettings(conversationId, muted = on) }) { summary = summary?.copy(muted = on) }

    fun deleteForMe(done: () -> Unit) = chatAction({ api.deleteChat(conversationId) }) { done() }

    fun report(reason: String) = chatAction({ api.report("user", summary?.counterpartUserId ?: return@chatAction, reason) }) {
        notice = "Thanks. Our team will look at this chat."
    }

    fun block(done: () -> Unit) = chatAction({ api.block(summary?.counterpartUserId ?: return@chatAction) }) { done() }

    private fun chatAction(call: suspend () -> Unit, then: () -> Unit) {
        viewModelScope.launch {
            apiCall { call() }.onSuccess { then() }.onFailure { notice = it.userMessage() }
        }
    }

    suspend fun refresh() {
        if (myId == null) apiCall { api.me() }.onSuccess { myId = it.id }
        if (summary == null) {
            apiCall { api.conversations() + api.conversations(archived = true) }
                .onSuccess { list -> summary = list.firstOrNull { it.id == conversationId } }
        }
        apiCall { api.messages(conversationId) }
            .onSuccess { page ->
                messages = mergeMessages(messages.orEmpty(), page.items)
                if (messages.orEmpty().size <= page.items.size) older = page.nextBefore
                readAt = page.counterpartReadAt
                deliveredAt = page.counterpartDeliveredAt
                markRead()
            }
            .onFailure { notice = it.userMessage() }
    }

    fun loadOlder() {
        val before = older ?: return
        if (loadingOlder) return
        loadingOlder = true
        viewModelScope.launch {
            apiCall { api.messages(conversationId, before) }.onSuccess { page ->
                messages = mergeMessages(page.items, messages.orEmpty())
                older = page.nextBefore
            }
            loadingOlder = false
        }
    }

    private fun onEvent(event: ChatEvent) {
        if (event.type == "reconnected") {
            viewModelScope.launch { refresh() }
            return
        }
        if (event.conversationId != conversationId) return
        when (event.type) {
            "typing" -> {
                otherTyping = true
                typingTimeout?.cancel()
                typingTimeout = viewModelScope.launch {
                    kotlinx.coroutines.delay(4_000)
                    otherTyping = false
                }
            }
            "message", "offer" -> {
                otherTyping = false
                val message = event.payload?.let { runCatching { PikzuJson.decodeFromJsonElement(Message.serializer(), it) }.getOrNull() }
                if (message != null) messages = mergeMessages(messages.orEmpty(), listOf(message))
                markRead()
            }
            "read" -> {
                readAt = maxIso(readAt, event.at())
                deliveredAt = maxIso(deliveredAt, event.at())
            }
            "delivered" -> deliveredAt = maxIso(deliveredAt, event.at())
        }
    }

    private fun maxIso(a: String?, b: String?): String? = listOfNotNull(a, b).maxByOrNull { runCatching { Instant.parse(it) }.getOrDefault(Instant.EPOCH) }

    /** Reads up to the newest message from the other side that is actually on screen. */
    private fun markRead() {
        if (!visible) return
        val newest = messages.orEmpty().lastOrNull { it.senderUserId != myId && !it.id.startsWith("local:") } ?: return
        if (newest.createdAt == lastReadSent) return
        lastReadSent = newest.createdAt
        viewModelScope.launch {
            apiCall { api.markRead(conversationId, newest.createdAt) }
            live.refreshUnread()
        }
    }

    /** Optimistic send: the bubble shows at once (clock tick), then swaps for the stored copy. */
    fun preview(link: ListingLink) {
        val key = "${link.handle}/${link.slug}"
        if (!requested.add(key)) return
        viewModelScope.launch {
            apiCall { api.listingBySlug(link.handle, link.slug) }.onSuccess { previews[key] = it }
        }
    }

    fun loadShareables() {
        if (shareables != null) return
        viewModelScope.launch {
            val current = summary?.listing?.id?.let { id -> apiCall { api.listing(id) }.getOrNull() }
            val mine = apiCall { api.myListings() }.getOrDefault(emptyList())
            val saved = apiCall { api.savedListings() }.getOrDefault(emptyList())
            shareables = shareGroups(current, mine, saved)
        }
    }

    /** Sends a listing as its link (shown as a product card), then the optional note as its own message. */
    fun shareListing(card: ListingCard, note: String = "") {
        send(card.shareLink())
        if (note.isNotBlank()) send(note.trim())
    }

    /** Photos being uploaded before they are sent. */
    var uploadingPhotos by mutableStateOf(0)
        private set

    /** Uploads one photo (already resized) and sends it as its own message. */
    fun sendPhoto(bytes: ByteArray) {
        uploadingPhotos++
        viewModelScope.launch {
            apiCall { api.uploadPhoto(bytes, "chat") }
                .onSuccess { url -> send("", listOf(url)) }
                .onFailure { notice = it.userMessage() }
            uploadingPhotos--
        }
    }

    fun send(text: String, attachments: List<String> = emptyList()) {
        val clientId = UUID.randomUUID().toString()
        val local = Message(
            id = "local:$clientId",
            senderUserId = myId.orEmpty(),
            kind = "text",
            body = text,
            attachments = attachments,
            clientId = clientId,
            createdAt = Instant.now().toString(),
        )
        messages = mergeMessages(messages.orEmpty(), listOf(local))
        post(local)
    }

    fun retry(local: Message) {
        failed = failed - local.clientId.orEmpty()
        post(local)
    }

    private fun post(local: Message) {
        val clientId = local.clientId ?: return
        viewModelScope.launch {
            apiCall { api.sendMessage(conversationId, local.body, clientId, local.attachments) }
                // A masked message explains itself inside its bubble; no extra banner.
                .onSuccess { stored -> messages = mergeMessages(messages.orEmpty(), listOf(stored)) }
                .onFailure {
                    failed = failed + clientId
                    notice = it.userMessage()
                }
        }
    }

    fun respond(offerId: String, accept: Boolean) = act { api.respondToOffer(offerId, accept) }

    fun counter(offerId: String, amountPaisa: Long) = act { api.counterOffer(offerId, amountPaisa) }

    private fun act(block: suspend () -> Unit) {
        busy = true
        notice = null
        viewModelScope.launch {
            apiCall { block() }.onFailure { notice = it.userMessage() }
            refresh()
            busy = false
        }
    }
}

private val QUICK_REPLIES = listOf("Is this still available?", "What's your best price?", "Can you show the flaws?", "When can you ship?")

@Composable
fun ThreadScreen(
    conversationId: String,
    onBack: () -> Unit = {},
    onOpenListing: (String) -> Unit = {},
    onBuy: (String) -> Unit = {},
    viewModel: ThreadViewModel = koinViewModel(key = conversationId) { parametersOf(conversationId) },
    live: ChatLive = org.koin.compose.koinInject(),
) {
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    LifecycleEventEffect(Lifecycle.Event.ON_RESUME) { viewModel.visible = true }
    LifecycleEventEffect(Lifecycle.Event.ON_PAUSE) { viewModel.visible = false }
    // Fallback when the live stream is down (bad network, proxy): poll while visible.
    LaunchedEffect(conversationId) {
        lifecycle.repeatOnLifecycle(Lifecycle.State.RESUMED) {
            while (true) {
                delay(15_000)
                if (!live.connected.value) viewModel.refresh()
            }
        }
    }

    val messages = viewModel.messages
    val myId = viewModel.myId
    val rows = remember(messages, myId) { threadRows(messages.orEmpty(), myId).asReversed() }
    val offerId = remember(messages, myId) { actionableOfferId(messages.orEmpty(), myId) }
    val list = rememberLazyListState()
    val scope = rememberCoroutineScope()
    var draft by remember { mutableStateOf("") }
    var counterFor by remember { mutableStateOf<String?>(null) }
    var sharingItem by remember { mutableStateOf(false) }
    var attachMenu by remember { mutableStateOf(false) }
    var reportOpen by remember { mutableStateOf(false) }
    var attachError by remember { mutableStateOf<String?>(null) }
    val confirm = rememberConfirmer()
    var unseen by remember { mutableIntStateOf(0) }

    // Newest is item 0 (reverse layout). Follow new messages only when already at the bottom;
    // otherwise count them on the jump button instead of yanking the reader away.
    val newestKey = rows.firstOrNull()?.key
    LaunchedEffect(newestKey) {
        if (newestKey == null) return@LaunchedEffect
        val newest = messages?.lastOrNull()
        val mineJustSent = newest != null && newest.senderUserId == myId
        if (list.firstVisibleItemIndex <= 1 || mineJustSent) {
            list.animateScrollToItem(0)
            unseen = 0
        } else {
            unseen++
        }
    }
    LaunchedEffect(list) {
        snapshotFlow { list.firstVisibleItemIndex }.collect { if (it <= 1) unseen = 0 }
    }
    // Reaching the oldest loaded message pages in older history.
    LaunchedEffect(list, rows.size) {
        snapshotFlow { list.layoutInfo.visibleItemsInfo.lastOrNull()?.index }
            .collect { last -> if (last != null && last >= rows.size - 3) viewModel.loadOlder() }
    }

    Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background).imePadding()) {
        ThreadHeader(viewModel.summary, onBack, onOpenListing, typing = viewModel.otherTyping) {
            ChatMenu(
                summary = viewModel.summary,
                onArchive = { on -> viewModel.setArchived(on) { if (on) onBack() } },
                onMute = viewModel::setMuted,
                onDelete = {
                    confirm.ask(
                        "Delete this chat?",
                        "It's removed for you only. The other person keeps their copy, and new messages will show up again.",
                        "Delete",
                    ) { viewModel.deleteForMe(onBack) }
                },
                onReport = { reportOpen = true },
                onBlock = {
                    confirm.ask(
                        "Block ${viewModel.summary?.counterpart?.name ?: "this user"}?",
                        "They can't message you or buy from you, and you won't see their listings. You can unblock them in Settings.",
                        "Block",
                    ) { viewModel.block(onBack) }
                },
            )
        }
        if (reportOpen) {
            ReportSheet(onDismiss = { reportOpen = false }) { reason ->
                reportOpen = false
                viewModel.report(reason)
            }
        }

        Box(Modifier.weight(1f).fillMaxWidth()) {
            if (messages == null) {
                ThreadSkeleton()
            } else {
                BoxWithConstraints(Modifier.fillMaxSize()) {
                    val bubbleMax = maxWidth * 0.78f
                    LazyColumn(
                        Modifier.fillMaxSize(),
                        state = list,
                        reverseLayout = true,
                        contentPadding = PaddingValues(start = 12.dp, end = 12.dp, top = 12.dp, bottom = 8.dp),
                    ) {
                        items(rows, key = { it.key }, contentType = { if (it is ThreadRow.Day) 0 else 1 }) { row ->
                            when (row) {
                                is ThreadRow.Day -> DayChip(row.label)
                                is ThreadRow.Bubble -> when (row.message.kind) {
                                    "system" -> SystemLine(row.message.body)
                                    else -> MessageBubble(
                                        row = row,
                                        maxWidth = bubbleMax,
                                        tick = when {
                                            !row.mine -> null
                                            row.message.clientId in viewModel.failed -> Tick.Failed
                                            row.message.id.startsWith("local:") -> Tick.Sending
                                            else -> tickFor(row.message, viewModel.readAt, viewModel.deliveredAt)
                                        },
                                        actionable = row.message.offerId != null && row.message.offerId == offerId,
                                        busy = viewModel.busy,
                                        onRetry = { viewModel.retry(row.message) },
                                        onAccept = { id ->
                                            confirm.ask(
                                                "Accept this offer?",
                                                "The buyer can check out at this price for 24 hours. The item is held for them until then.",
                                                "Accept offer",
                                            ) { viewModel.respond(id, accept = true) }
                                        },
                                        onDecline = { id ->
                                            confirm.ask(
                                                "Decline this offer?",
                                                "The buyer is told you declined. They can still make a new offer.",
                                                "Decline",
                                                danger = true,
                                            ) { viewModel.respond(id, accept = false) }
                                        },
                                        onCounter = { counterFor = it },
                                        previews = viewModel.previews,
                                        onPreview = viewModel::preview,
                                        onOpenListing = onOpenListing,
                                        onBuy = onBuy,
                                    )
                                }
                            }
                        }
                        item(key = "safety", contentType = 2) { SafetyBanner() }
                    }
                }
            }
            JumpToLatest(
                visible = list.firstVisibleItemIndex > 2,
                unseen = unseen,
                modifier = Modifier.align(Alignment.BottomEnd).padding(16.dp),
            ) {
                scope.launch { list.animateScrollToItem(0) }
            }
        }

        Box(Modifier.padding(horizontal = 16.dp)) { ErrorText(viewModel.notice) }
        if (draft.isEmpty() && messages != null && messages.size < 3) {
            LazyRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                items(QUICK_REPLIES) { reply -> AssistChip(onClick = { viewModel.send(reply) }, label = { Text(reply) }, shape = CircleShape) }
            }
        }
        Composer(
            draft,
            onDraft = {
                draft = it.take(1000)
                if (it.isNotBlank()) viewModel.onTyping()
            },
            onSend = {
                viewModel.send(draft.trim())
                draft = ""
            },
            onAttach = { attachMenu = true },
            uploading = viewModel.uploadingPhotos > 0,
        )
        val pickPhoto = rememberPhotoPicker(CropSpec.Whole, maxItems = 4, onPhoto = viewModel::sendPhoto, onError = { notice -> attachError = notice })
        if (attachMenu) {
            ModalBottomSheet(onDismissRequest = { attachMenu = false }) {
                Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 12.dp)) {
                    ListItem(
                        headlineContent = { Text("Photo") },
                        supportingContent = { Text("Receipts, damage, anything you need to show") },
                        leadingContent = { Icon(Icons.Rounded.PhotoLibrary, null) },
                        modifier = Modifier.clickable {
                            attachMenu = false
                            pickPhoto()
                        },
                    )
                    ListItem(
                        headlineContent = { Text("Share an item") },
                        supportingContent = { Text("Send a listing with its price and Buy button") },
                        leadingContent = { Icon(Icons.Rounded.Sell, null) },
                        modifier = Modifier.clickable {
                            attachMenu = false
                            viewModel.loadShareables()
                            sharingItem = true
                        },
                    )
                }
            }
        }
        attachError?.let { Box(Modifier.padding(horizontal = 16.dp)) { ErrorText(it) } }
    }

    confirm.Host()
    if (sharingItem) {
        ShareItemSheet(viewModel.shareables, onDismiss = { sharingItem = false }) { card, note ->
            sharingItem = false
            viewModel.shareListing(card, note)
        }
    }
    counterFor?.let { id ->
        CounterDialog(onDismiss = { counterFor = null }) { amount ->
            counterFor = null
            viewModel.counter(id, amount)
        }
    }
}

@Composable
private fun ThreadHeader(
    summary: ConversationSummary?,
    onBack: () -> Unit,
    onOpenListing: (String) -> Unit,
    typing: Boolean = false,
    menu: @Composable () -> Unit = {},
) {
    Surface(color = MaterialTheme.colorScheme.surfaceContainerLowest, shadowElevation = 2.dp) {
        Column(Modifier.fillMaxWidth().statusBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 6.dp), verticalAlignment = Alignment.CenterVertically) {
                BackButton(onBack)
                Avatar(summary?.counterpart?.name ?: "?", size = 40.dp, ring = summary?.role == "buyer")
                Column(Modifier.weight(1f).padding(horizontal = 12.dp)) {
                    Text(summary?.who() ?: "Conversation", style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    AnimatedContent(typing, label = "typing") { isTyping ->
                        if (isTyping) {
                            Text("typing…", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.primary)
                        } else {
                            MutedText(if (summary?.role == "seller") "Buyer" else "Seller · replies in-app")
                        }
                    }
                }
                menu()
            }
            if (summary != null) {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f))
                // Pinned item context: what this chat is about, one tap to the listing.
                Row(
                    Modifier
                        .fillMaxWidth()
                        .clickable(onClickLabel = "View item") { onOpenListing(summary.listing.id) }
                        .padding(horizontal = 16.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    AsyncImage(
                        summary.listing.poster?.let(::resolveMediaUrl),
                        contentDescription = null,
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.size(40.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh),
                    )
                    Column(Modifier.weight(1f)) {
                        Text(summary.listing.title, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        summary.listing.pricePaisa?.let { MutedText(formatNpr(it)) }
                    }
                    Text("View", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.secondary)
                }
            }
        }
    }
}

@Composable
private fun DayChip(label: String) {
    Box(Modifier.fillMaxWidth().padding(vertical = 10.dp), contentAlignment = Alignment.Center) {
        Text(
            label,
            style = MaterialTheme.typography.labelMedium,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
            modifier = Modifier.clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh).padding(horizontal = 12.dp, vertical = 4.dp),
        )
    }
}

@Composable
private fun SystemLine(text: String) {
    Text(
        text,
        style = MaterialTheme.typography.labelMedium,
        color = MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.fillMaxWidth().padding(vertical = 8.dp),
        textAlign = androidx.compose.ui.text.style.TextAlign.Center,
    )
}

@Composable
private fun MessageBubble(
    row: ThreadRow.Bubble,
    maxWidth: androidx.compose.ui.unit.Dp,
    tick: Tick?,
    actionable: Boolean,
    busy: Boolean,
    onRetry: () -> Unit,
    onAccept: (String) -> Unit,
    onDecline: (String) -> Unit,
    onCounter: (String) -> Unit,
    previews: Map<String, ListingCard?> = emptyMap(),
    onPreview: (ListingLink) -> Unit = {},
    onOpenListing: (String) -> Unit = {},
    onBuy: (String) -> Unit = {},
) {
    val message = row.message
    val mine = row.mine
    val offer = message.kind == "offer"
    val big = 20.dp
    val joint = 6.dp
    val shape = if (mine) {
        RoundedCornerShape(topStart = big, topEnd = if (row.first) big else joint, bottomEnd = if (row.last) 4.dp else joint, bottomStart = big)
    } else {
        RoundedCornerShape(topStart = if (row.first) big else joint, topEnd = big, bottomEnd = big, bottomStart = if (row.last) 4.dp else joint)
    }
    val container = when {
        offer -> Pikzu.colors.marigold
        // Own messages: deep brand lilac (white text) in both themes, never near-white.
        mine -> MineBubble
        else -> MaterialTheme.colorScheme.surfaceContainerLowest
    }
    val ink = when {
        offer -> Pikzu.colors.onMarigold
        mine -> Color.White
        else -> MaterialTheme.colorScheme.onSurface
    }
    Column(
        Modifier.fillMaxWidth().padding(top = if (row.first) 10.dp else 2.dp),
        horizontalAlignment = if (mine) Alignment.End else Alignment.Start,
    ) {
        Column(
            Modifier
                .widthIn(min = 72.dp, max = maxWidth)
                .clip(shape)
                .background(container)
                .then(if (tick == Tick.Failed) Modifier.clickable(onClickLabel = "Retry sending", onClick = onRetry) else Modifier)
                .padding(start = 12.dp, end = 10.dp, top = 8.dp, bottom = 6.dp),
            verticalArrangement = Arrangement.spacedBy(4.dp),
        ) {
            if (offer) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Icon(Icons.Rounded.LocalOffer, null, Modifier.size(16.dp), tint = ink)
                    Text("Offer", style = MaterialTheme.typography.labelLarge, color = ink)
                }
            }
            if (message.attachments.isNotEmpty()) ChatPhotos(message.attachments)
            val links = remember(message.body) { listingLinks(message.body, BuildConfig.WEB_URL) }
            if (message.body.isNotBlank() && (links.isEmpty() || !isOnlyLink(message.body, BuildConfig.WEB_URL))) {
                Text(message.body, color = ink, style = MaterialTheme.typography.bodyLarge)
            }
            links.forEach { link ->
                LaunchedEffect(link) { onPreview(link) }
                ListingLinkCard(previews["${link.handle}/${link.slug}"], onOpen = onOpenListing, onBuy = onBuy, ink = ink)
            }
            if (message.wasMasked) {
                Text("Contact details were hidden for your safety.", color = ink.copy(alpha = 0.7f), style = MaterialTheme.typography.bodySmall)
            }
            // Time and ticks sit on their own line inside the bubble, so they never overlap text.
            Row(Modifier.align(Alignment.End), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                Text(clockTime(message.createdAt), style = MaterialTheme.typography.labelSmall, color = ink.copy(alpha = 0.66f))
                if (tick != null) TickIcon(tick, ink.copy(alpha = 0.72f), Modifier.size(15.dp))
            }
            if (actionable && message.offerId != null) {
                val id = message.offerId!!
                Row(horizontalArrangement = Arrangement.spacedBy(6.dp), modifier = Modifier.padding(top = 4.dp)) {
                    PikzuButton("Accept", { onAccept(id) }, style = PikzuButtonStyle.Primary, fillWidth = false, enabled = !busy)
                    PikzuButton("Counter", { onCounter(id) }, style = PikzuButtonStyle.Tonal, fillWidth = false, enabled = !busy)
                }
                TextButton(onClick = { onDecline(id) }, enabled = !busy) { Text("Decline", color = ink) }
            }
        }
        if (tick == Tick.Failed) {
            Text("Not sent · tap to retry", style = MaterialTheme.typography.labelSmall, color = Pikzu.colors.danger, modifier = Modifier.padding(top = 2.dp, end = 4.dp))
        }
    }
}

@Composable
private fun TickIcon(tick: Tick, tint: Color, modifier: Modifier = Modifier) {
    val (icon: ImageVector, description: String) = when (tick) {
        Tick.Sending -> Icons.Rounded.Schedule to "Sending"
        Tick.Failed -> Icons.Rounded.ErrorOutline to "Not sent"
        Tick.Sent -> Icons.Rounded.Done to "Sent"
        Tick.Delivered -> Icons.Rounded.DoneAll to "Delivered"
        Tick.Read -> Icons.Rounded.DoneAll to "Seen"
    }
    // Seen is the one coloured state (sky on ink, violet on light), so it reads at a glance.
    val read = if (Pikzu.colors.isDark) PikzuTokens.PrismViolet else PikzuTokens.PrismSky
    val color = when (tick) {
        Tick.Read -> read
        Tick.Failed -> Pikzu.colors.danger
        else -> tint
    }
    Icon(icon, contentDescription = description, tint = color, modifier = modifier)
}

@Composable
private fun JumpToLatest(visible: Boolean, unseen: Int, modifier: Modifier = Modifier, onClick: () -> Unit) {
    AnimatedVisibility(visible, modifier, enter = scaleIn() + fadeIn(), exit = scaleOut() + fadeOut()) {
        BadgedBox(badge = { if (unseen > 0) Badge { Text(unseen.toString()) } }) {
            SmallFloatingActionButton(onClick = onClick, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Icon(Icons.Rounded.KeyboardArrowDown, contentDescription = "Jump to latest")
            }
        }
    }
}

@Composable
private fun Composer(draft: String, onDraft: (String) -> Unit, onSend: () -> Unit, onAttach: () -> Unit = {}, uploading: Boolean = false) {
    Surface(color = MaterialTheme.colorScheme.background) {
        Row(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp),
            verticalAlignment = Alignment.Bottom,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            IconButton(onClick = onAttach, modifier = Modifier.padding(bottom = 2.dp).size(52.dp)) {
                if (uploading) {
                    CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.dp)
                } else {
                    Icon(Icons.Rounded.AddCircleOutline, contentDescription = "Attach a photo or item", tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            OutlinedTextField(
                draft,
                onDraft,
                Modifier.weight(1f),
                placeholder = { Text("Message") },
                shape = RoundedCornerShape(26.dp),
                maxLines = 5,
                keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                colors = OutlinedTextFieldDefaults.colors(
                    unfocusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                    focusedContainerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
                    unfocusedBorderColor = MaterialTheme.colorScheme.outlineVariant,
                ),
            )
            val canSend = draft.isNotBlank()
            val container by animateColorAsState(
                if (canSend) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                label = "send",
            )
            IconButton(
                onClick = onSend,
                enabled = canSend,
                modifier = Modifier.padding(bottom = 2.dp).size(52.dp).clip(CircleShape).background(container),
            ) {
                Icon(
                    Icons.AutoMirrored.Rounded.Send,
                    contentDescription = "Send",
                    tint = if (canSend) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
        }
    }
}

@Composable
private fun SafetyBanner() {
    Row(
        Modifier
            .fillMaxWidth()
            .padding(bottom = 8.dp)
            .clip(MaterialTheme.shapes.medium)
            .background(Pikzu.colors.protectedMoney.copy(alpha = 0.1f))
            .padding(12.dp),
        horizontalArrangement = Arrangement.spacedBy(10.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Icon(Icons.Rounded.Shield, null, tint = Pikzu.colors.protectedMoney)
        Text(
            "Pay inside Pikzu to stay protected. Phone numbers and links are hidden automatically.",
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurface,
        )
    }
}

@Composable
private fun CounterDialog(onDismiss: () -> Unit, onCounter: (Long) -> Unit) {
    var rupees by remember { mutableStateOf("") }
    val amount = rupees.toLongOrNull()?.takeIf { it > 0 }
    AlertDialog(
        onDismissRequest = onDismiss,
        title = { Text("Counter offer") },
        text = {
            OutlinedTextField(
                rupees,
                { rupees = it.filter(Char::isDigit).take(7) },
                label = { Text("Your price") },
                prefix = { Text("Rs ") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            )
        },
        confirmButton = { TextButton(onClick = { amount?.let { onCounter(it * 100) } }, enabled = amount != null) { Text("Send") } },
        dismissButton = { TextButton(onClick = onDismiss) { Text("Cancel") } },
    )
}

/**
 * A shared listing inside a chat bubble: photo, title, price and state, with View and Buy.
 * Loads from the link; a removed listing says so instead of failing silently.
 */
@Composable
private fun ListingLinkCard(card: ListingCard?, onOpen: (String) -> Unit, onBuy: (String) -> Unit, ink: Color = MaterialTheme.colorScheme.onSurface) {
    // Tinted from the bubble's own text colour, so the card sits inside the bubble instead of
    // punching a white hole in it (my bubbles are primary-coloured).
    val muted = ink.copy(alpha = 0.7f)
    Surface(
        shape = RoundedCornerShape(16.dp),
        color = ink.copy(alpha = 0.08f),
        contentColor = ink,
        border = androidx.compose.foundation.BorderStroke(1.dp, ink.copy(alpha = 0.12f)),
        modifier = Modifier.widthIn(min = 220.dp).padding(top = 2.dp),
    ) {
        if (card == null) {
            Row(Modifier.padding(10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                Box(Modifier.size(56.dp, 70.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh))
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Box(Modifier.size(120.dp, 12.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh))
                    Box(Modifier.size(72.dp, 12.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh))
                }
            }
            return@Surface
        }
        val available = card.status == "active"
        Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                Modifier.clip(RoundedCornerShape(12.dp)).clickable(onClickLabel = "View item") { onOpen(card.id) },
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                AsyncImage(
                    card.thumbUrl(240),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(56.dp, 70.dp).clip(RoundedCornerShape(12.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh),
                )
                Column(Modifier.weight(1f, fill = false), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(card.title, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(formatNpr(card.nowPaisa), style = MaterialTheme.typography.titleMedium)
                    Text(
                        if (available) "@${card.seller.handle}" else if (card.status == "reserved") "Reserved" else "No longer available",
                        style = MaterialTheme.typography.labelSmall,
                        color = if (available) muted else Pikzu.colors.danger,
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PikzuButton("View", { onOpen(card.id) }, modifier = Modifier.weight(1f), style = PikzuButtonStyle.Tonal)
                if (available) PikzuButton("Buy", { onBuy(card.id) }, modifier = Modifier.weight(1f))
            }
        }
    }
}

/** Pick an item to send into this chat: this chat's item, your listings, your saved items. */
/**
 * Share an item into this chat: search, pick from this chat's item / your listings / saved items,
 * add an optional message, send. The item arrives as a product card, the message right after it.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ShareItemSheet(groups: ShareGroups?, onDismiss: () -> Unit, onSend: (ListingCard, String) -> Unit) {
    var query by remember { mutableStateOf("") }
    var picked by remember { mutableStateOf<ListingCard?>(null) }
    var note by remember { mutableStateOf("") }
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().imePadding()) {
            Text("Share an item", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(horizontal = 24.dp, vertical = 4.dp))
            SearchField(query, { query = it }, placeholder = "Search your items and saved", modifier = Modifier.padding(horizontal = 20.dp, vertical = 8.dp))
            when {
                groups == null -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { LoadingIndicator() }
                groups.isEmpty() -> Text(
                    "Nothing to share yet. Save items you like, or list one of yours.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(24.dp),
                )
                else -> LazyColumn(Modifier.weight(1f, fill = false).heightIn(max = 420.dp)) {
                    groups.sections(query).forEach { (title, cards) ->
                        item(key = "h:$title") {
                            Text(title, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(start = 24.dp, top = 12.dp, bottom = 4.dp))
                        }
                        items(cards, key = { "$title:${it.id}" }) { card ->
                            val selected = picked?.id == card.id
                            ListItem(
                                headlineContent = { Text(card.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                                supportingContent = { Text("${formatNpr(card.nowPaisa)} · @${card.seller.handle}${if (card.status == "reserved") " · Reserved" else ""}") },
                                leadingContent = {
                                    AsyncImage(
                                        card.thumbUrl(160),
                                        contentDescription = null,
                                        contentScale = ContentScale.Crop,
                                        modifier = Modifier.size(48.dp, 60.dp).clip(RoundedCornerShape(10.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh),
                                    )
                                },
                                trailingContent = { RadioButton(selected = selected, onClick = { picked = card }) },
                                modifier = Modifier.padding(horizontal = 8.dp).clip(RoundedCornerShape(16.dp)).clickable { picked = card },
                                colors = ListItemDefaults.colors(
                                    containerColor = if (selected) MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.5f) else Color.Transparent,
                                ),
                            )
                        }
                    }
                }
            }
            // The message row, like the chat composer: optional note + send.
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                OutlinedTextField(
                    note,
                    { note = it.take(500) },
                    Modifier.weight(1f),
                    placeholder = { Text(if (picked == null) "Pick an item above" else "Add a message (optional)") },
                    shape = RoundedCornerShape(26.dp),
                    maxLines = 3,
                    enabled = picked != null,
                    keyboardOptions = KeyboardOptions(capitalization = KeyboardCapitalization.Sentences),
                )
                val ready = picked != null
                IconButton(
                    onClick = { picked?.let { onSend(it, note) } },
                    enabled = ready,
                    modifier = Modifier.size(52.dp).clip(CircleShape)
                        .background(if (ready) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh),
                ) {
                    Icon(Icons.AutoMirrored.Rounded.Send, "Send item", tint = if (ready) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/**
 * "Pikzu chat" from the share sheet: pick a conversation, the link goes in as a product card and
 * the chat opens. Lives here so the feed doesn't need to know about chats.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun ChatPickerSheet(card: ListingCard, onDismiss: () -> Unit, onSent: (conversationId: String) -> Unit, viewModel: InboxViewModel = koinViewModel()) {
    val scope = rememberCoroutineScope()
    val api: PikzuApi = org.koin.compose.koinInject()
    var sending by remember { mutableStateOf<String?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    LaunchedEffect(Unit) { viewModel.load() }
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 12.dp)) {
            Text("Send to a chat", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
            Text(card.title, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.padding(horizontal = 24.dp))
            error?.let { Text(it, color = Pikzu.colors.danger, style = MaterialTheme.typography.bodySmall, modifier = Modifier.padding(horizontal = 24.dp, vertical = 4.dp)) }
            val list = viewModel.conversations
            when {
                viewModel.needsSignIn -> Text("Sign in to chat with sellers.", modifier = Modifier.padding(24.dp))
                list == null -> Box(Modifier.fillMaxWidth().padding(32.dp), contentAlignment = Alignment.Center) { LoadingIndicator() }
                list.isEmpty() -> Text(
                    "No chats yet. Ask a seller about an item to start one.",
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(24.dp),
                )
                else -> LazyColumn(Modifier.heightIn(max = 480.dp)) {
                    items(list, key = { it.id }) { c ->
                        ListItem(
                            headlineContent = { Text(c.counterpart.handle?.let { "@$it" } ?: c.counterpart.name) },
                            supportingContent = { Text(c.listing.title, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                            leadingContent = { Avatar(c.counterpart.name, size = 44.dp) },
                            trailingContent = {
                                if (sending == c.id) LoadingIndicator(Modifier.size(28.dp))
                                else Icon(Icons.AutoMirrored.Rounded.Send, contentDescription = "Send")
                            },
                            modifier = Modifier.clickable(enabled = sending == null) {
                                sending = c.id
                                scope.launch {
                                    apiCall { api.sendMessage(c.id, card.shareLink(), UUID.randomUUID().toString()) }
                                        .onSuccess { onSent(c.id) }
                                        .onFailure {
                                            sending = null
                                            error = it.userMessage()
                                        }
                                }
                            }.padding(horizontal = 8.dp),
                            colors = ListItemDefaults.colors(containerColor = Color.Transparent),
                        )
                    }
                }
            }
        }
    }
}

/** Shareable listings, grouped for the share sheet. */
data class ShareGroups(val thisChat: List<ListingCard>, val mine: List<ListingCard>, val saved: List<ListingCard>) {
    fun isEmpty() = thisChat.isEmpty() && mine.isEmpty() && saved.isEmpty()

    /** Non-empty sections whose titles match [query] (case-insensitive), in display order. */
    fun sections(query: String): List<Pair<String, List<ListingCard>>> {
        val q = query.trim()
        fun List<ListingCard>.match() = if (q.isEmpty()) this else filter { it.title.contains(q, ignoreCase = true) || it.seller.handle.contains(q, ignoreCase = true) }
        return listOf("In this chat" to thisChat.match(), "Your listings" to mine.match(), "Saved" to saved.match()).filter { it.second.isNotEmpty() }
    }
}

/** Only items someone could still buy; an item appears once, in the first group it belongs to. */
fun shareGroups(current: ListingCard?, mine: List<ListingCard>, saved: List<ListingCard>): ShareGroups {
    fun ListingCard.open() = status == "active" || status == "reserved"
    val chat = listOfNotNull(current).filter { it.open() }
    val seen = chat.mapTo(HashSet()) { it.id }
    val own = mine.filter { it.open() && seen.add(it.id) }
    val fav = saved.filter { it.open() && seen.add(it.id) }
    return ShareGroups(chat, own, fav)
}

/** Photos in a bubble: one large, or a 2-column grid; tap for the full-screen viewer. */
@Composable
private fun ChatPhotos(urls: List<String>) {
    var viewing by remember { mutableStateOf<Int?>(null) }
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        urls.chunked(if (urls.size == 1) 1 else 2).forEachIndexed { row, pair ->
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                pair.forEachIndexed { col, url ->
                    AsyncImage(
                        cldSized(url, 640),
                        contentDescription = "Photo",
                        contentScale = ContentScale.Crop,
                        modifier = Modifier
                            .size(if (urls.size == 1) 220.dp else 108.dp)
                            .clip(RoundedCornerShape(14.dp))
                            .background(MaterialTheme.colorScheme.surfaceContainerHigh)
                            .clickable(onClickLabel = "View photo") { viewing = row * 2 + col },
                    )
                }
            }
        }
    }
    viewing?.let { start -> PhotoViewer(urls, start, onClose = { viewing = null }) }
}

/** Chat actions (for me only): archive, mute, delete; and safety: report, block. */
@Composable
private fun ChatMenu(
    summary: ConversationSummary?,
    onArchive: (Boolean) -> Unit,
    onMute: (Boolean) -> Unit,
    onDelete: () -> Unit,
    onReport: () -> Unit,
    onBlock: () -> Unit,
) {
    if (summary == null) return
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) { Icon(Icons.Rounded.MoreVert, "Chat options") }
        DropdownMenu(open, onDismissRequest = { open = false }) {
            DropdownMenuItem(
                text = { Text(if (summary.archived) "Unarchive" else "Archive") },
                leadingIcon = { Icon(if (summary.archived) Icons.Rounded.Unarchive else Icons.Rounded.Archive, null) },
                onClick = { open = false; onArchive(!summary.archived) },
            )
            DropdownMenuItem(
                text = { Text(if (summary.muted) "Unmute" else "Mute notifications") },
                leadingIcon = { Icon(if (summary.muted) Icons.Rounded.NotificationsActive else Icons.Rounded.NotificationsOff, null) },
                onClick = { open = false; onMute(!summary.muted) },
            )
            DropdownMenuItem(
                text = { Text("Delete chat") },
                leadingIcon = { Icon(Icons.Rounded.DeleteOutline, null) },
                onClick = { open = false; onDelete() },
            )
            if (summary.counterpartUserId != null) {
                HorizontalDivider()
                DropdownMenuItem(
                    text = { Text("Report") },
                    leadingIcon = { Icon(Icons.Rounded.Flag, null) },
                    onClick = { open = false; onReport() },
                )
                DropdownMenuItem(
                    text = { Text("Block", color = Pikzu.colors.danger) },
                    leadingIcon = { Icon(Icons.Rounded.Block, null, tint = Pikzu.colors.danger) },
                    onClick = { open = false; onBlock() },
                )
            }
        }
    }
}

private val REPORT_REASONS = listOf(
    "scam" to "Scam or asking to pay outside Pikzu",
    "harassment" to "Rude, threatening or harassing",
    "prohibited" to "Selling something not allowed",
    "misleading" to "Lying about the item",
    "other" to "Something else",
)

@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun ReportSheet(onDismiss: () -> Unit, onReport: (String) -> Unit) {
    ModalBottomSheet(onDismissRequest = onDismiss) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(bottom = 12.dp)) {
            Text("Report this chat", style = MaterialTheme.typography.titleLarge, modifier = Modifier.padding(horizontal = 24.dp, vertical = 8.dp))
            MutedText("Our team reviews every report. They won't know it was you.", modifier = Modifier.padding(horizontal = 24.dp))
            Spacer(Modifier.height(8.dp))
            REPORT_REASONS.forEach { (code, label) ->
                ListItem(headlineContent = { Text(label) }, modifier = Modifier.clickable { onReport(code) })
            }
        }
    }
}

/** Own chat bubble: the deep end of the brand lilac. */
private val MineBubble = Color(0xFF5B4BD6)
