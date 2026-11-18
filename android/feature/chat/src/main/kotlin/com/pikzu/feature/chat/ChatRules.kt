package com.pikzu.feature.chat

import com.pikzu.core.network.Message
import java.time.Duration
import java.time.Instant
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.time.temporal.ChronoUnit
import java.util.Locale

/** Chat times are shown in Nepal time whatever the phone's zone (plan: store UTC, show UTC+05:45). */
val Kathmandu: ZoneId = ZoneId.of("Asia/Kathmandu")

private val ClockFormat = DateTimeFormatter.ofPattern("h:mm a", Locale.ENGLISH).withZone(Kathmandu)
private val DayThisYear = DateTimeFormatter.ofPattern("EEE, d MMM", Locale.ENGLISH).withZone(Kathmandu)
private val DayOtherYear = DateTimeFormatter.ofPattern("d MMM yyyy", Locale.ENGLISH).withZone(Kathmandu)

/** Consecutive messages from one sender within this gap read as one burst (one tail, tighter spacing). */
private val BurstGap: Duration = Duration.ofMinutes(5)

private fun instant(iso: String): Instant = runCatching { Instant.parse(iso) }.getOrDefault(Instant.EPOCH)

/** "Today", "Yesterday", "Sun, 15 Nov", or "3 Feb 2025" — by the Kathmandu calendar. */
fun dayLabel(iso: String, now: Instant = Instant.now()): String {
    val day = instant(iso).atZone(Kathmandu).toLocalDate()
    val today = now.atZone(Kathmandu).toLocalDate()
    return when {
        day == today -> "Today"
        day == today.minusDays(1) -> "Yesterday"
        day.year == today.year -> DayThisYear.format(instant(iso))
        else -> DayOtherYear.format(instant(iso))
    }
}

fun clockTime(iso: String): String = ClockFormat.format(instant(iso))

enum class Tick { Sending, Failed, Sent, Delivered, Read }

/** Delivery state of one of my messages, from the other side's receipt pointers (ms precision). */
fun tickFor(message: Message, readAt: String?, deliveredAt: String?): Tick {
    val at = instant(message.createdAt).truncatedTo(ChronoUnit.MILLIS)
    fun covers(pointer: String?) = pointer != null && !instant(pointer).isBefore(at)
    return when {
        covers(readAt) -> Tick.Read
        covers(deliveredAt) -> Tick.Delivered
        else -> Tick.Sent
    }
}

/** A row in the thread list: a day separator or a message bubble with its place in a burst. */
sealed interface ThreadRow {
    val key: String

    data class Day(val label: String) : ThreadRow {
        override val key = "day:$label"
    }

    data class Bubble(val message: Message, val mine: Boolean, val first: Boolean, val last: Boolean) : ThreadRow {
        override val key = "m:${message.id}"
    }
}

/**
 * Oldest-first rows: a day header whenever the Kathmandu date changes, bubbles flagged as first /
 * last of a same-sender burst. Stable keys, so the list never re-binds (or jumps) on refresh.
 */
fun threadRows(messages: List<Message>, myId: String?, now: Instant = Instant.now()): List<ThreadRow> {
    val rows = ArrayList<ThreadRow>(messages.size + 4)
    var lastDay: String? = null
    messages.forEachIndexed { i, m ->
        val day = dayLabel(m.createdAt, now)
        if (day != lastDay) {
            rows += ThreadRow.Day(day)
            lastDay = day
        }
        val prev = messages.getOrNull(i - 1)
        val next = messages.getOrNull(i + 1)
        fun joined(a: Message?, b: Message?): Boolean = a != null && b != null &&
            a.senderUserId == b.senderUserId && a.kind == "text" && b.kind == "text" &&
            dayLabel(a.createdAt, now) == dayLabel(b.createdAt, now) &&
            Duration.between(instant(a.createdAt), instant(b.createdAt)).abs() <= BurstGap
        rows += ThreadRow.Bubble(m, mine = m.senderUserId == myId, first = !joined(prev, m), last = !joined(m, next))
    }
    return rows
}

/**
 * Union of what is on screen and what just arrived: one copy per id, a pending local send
 * ("local:<clientId>") replaced by the stored message with the same clientId, oldest first.
 */
fun mergeMessages(current: List<Message>, incoming: List<Message>): List<Message> {
    val stored = incoming.mapNotNullTo(HashSet()) { it.clientId }
    val byId = LinkedHashMap<String, Message>()
    for (m in current) {
        if (m.id.startsWith("local:") && m.clientId in stored) continue
        byId[m.id] = m
    }
    for (m in incoming) byId[m.id] = m
    return byId.values.sortedWith(compareBy<Message>({ instant(it.createdAt) }, { it.id.startsWith("local:") }, { it.id }))
}

/**
 * The offer the user can still answer: the latest offer or offer outcome in the thread, if it is
 * an offer (or counter) from the other side. Accept/decline add a system message, which closes it.
 */
fun actionableOfferId(messages: List<Message>, myId: String?): String? {
    val latest = messages.lastOrNull { it.offerId != null && (it.kind == "offer" || it.kind == "system") } ?: return null
    return latest.offerId.takeIf { latest.kind == "offer" && latest.senderUserId != myId }
}

/** A shared Pikzu listing (`<web>/@handle/slug`), shown in chat as a product card. */
data class ListingLink(val handle: String, val slug: String)

private val LISTING_URL = Regex("""https?://([A-Za-z0-9.-]+(?::\d+)?)/@([A-Za-z0-9_.]{2,30})/([a-z0-9][a-z0-9-]{1,120})""")

/** Our own domains only (the configured web origin and pikzu.com), so lookalikes stay plain text. */
private fun ourHosts(webUrl: String): Set<String> =
    setOf(webUrl.substringAfter("://").trimEnd('/').lowercase(), "pikzu.com", "www.pikzu.com")

/** Listing links in a message, in order, without repeats (at most 3 cards per message). */
fun listingLinks(text: String, webUrl: String): List<ListingLink> {
    val hosts = ourHosts(webUrl)
    return LISTING_URL.findAll(text)
        .filter { it.groupValues[1].lowercase() in hosts }
        .map { ListingLink(it.groupValues[2].lowercase(), it.groupValues[3]) }
        .distinct()
        .take(3)
        .toList()
}

/** True when the message is nothing but one listing link (then only the card is shown). */
fun isOnlyLink(text: String, webUrl: String): Boolean {
    val t = text.trim()
    val m = LISTING_URL.matchEntire(t) ?: return false
    return m.groupValues[1].lowercase() in ourHosts(webUrl)
}

