package com.pikzu.app

import android.content.Context
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.MutableTransitionState
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AutoAwesome
import androidx.compose.material.icons.rounded.Campaign
import androidx.compose.material.icons.rounded.Celebration
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.LocalOffer
import androidx.compose.material.icons.rounded.Notifications
import androidx.compose.material3.Icon
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.window.DialogWindowProvider
import androidx.compose.ui.platform.LocalView
import androidx.compose.foundation.layout.systemBarsPadding
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.runtime.key
import androidx.compose.runtime.SideEffect
import androidx.compose.foundation.layout.width
import android.os.Build
import android.view.WindowManager
import androidx.compose.runtime.DisposableEffect
import androidx.compose.foundation.gestures.Orientation
import androidx.compose.foundation.gestures.draggable
import androidx.compose.foundation.gestures.rememberDraggableState
import androidx.compose.animation.core.animate
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.derivedStateOf
import androidx.compose.ui.layout.onSizeChanged
import kotlinx.coroutines.Job
import kotlin.math.roundToInt
import kotlin.math.ceil
import kotlin.math.floor
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import coil3.compose.AsyncImage
import com.pikzu.core.network.Announcement
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.resolveMediaUrl
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private data class AnnTheme(val bg: Color, val ink: Color, val ctaBg: Color, val ctaInk: Color)

private val INK = Color(0xFF141416)
private val THEMES = mapOf(
    "accent" to AnnTheme(Color(0xFFFFC929), INK, INK, Color.White),
    "violet" to AnnTheme(Color(0xFF6E56CF), Color.White, Color.White, INK),
    "sky" to AnnTheme(Color(0xFF9FD3FF), INK, INK, Color.White),
    "pink" to AnnTheme(Color(0xFFFFB3D9), INK, INK, Color.White),
    "green" to AnnTheme(Color(0xFF12B76A), Color.White, Color.White, INK),
    "dark" to AnnTheme(INK, Color.White, Color(0xFFFFC929), INK),
)

/** True while the deck is up: the app blurs itself behind it (phones without window blur too). */
object AnnouncementOverlay {
    var showing by mutableStateOf(false)
        internal set
}

/** When each announcement was last shown; "session" ones only for this process. */
private object AnnouncementSeen {
    private const val PREFS = "pz_announcements"
    private val thisSession = mutableSetOf<String>()

    private fun key(a: Announcement) = "${a.id}:${a.updatedAt}"

    fun isDue(context: Context, a: Announcement): Boolean {
        val k = key(a)
        if (k in thisSession) return false
        return when (a.frequency) {
            "always", "session" -> true
            else -> {
                val at = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).getLong(k, 0L)
                at == 0L || (a.frequency == "daily" && System.currentTimeMillis() - at > 86_400_000L)
            }
        }
    }

    fun mark(context: Context, a: Announcement) {
        val k = key(a)
        thisSession += k
        if (a.frequency == "once" || a.frequency == "daily") {
            context.getSharedPreferences(PREFS, Context.MODE_PRIVATE).edit().putLong(k, System.currentTimeMillis()).apply()
        }
    }
}

/**
 * Admin announcements (notices, promos, deals, celebrations) as a centred deck over a blurred
 * scrim, in its own window (always above the video feed, sheets and the tab bar). Several due
 * at once form a stack: the next cards peek out above, the deck moves on by itself when the ring
 * under it runs out, and people can swipe between cards. Close dismisses the whole deck.
 * [quiet] holds it back (checkout, sign-in, selling).
 */
@Composable
fun AnnouncementHost(api: PikzuApi, quiet: Boolean, onLink: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var deck by remember { mutableStateOf<List<Announcement>>(emptyList()) }
    var picked by remember { mutableStateOf(false) }
    val visible = remember { MutableTransitionState(false) }

    // Fetched at once and shown as soon as the app is on screen (no long wait).
    LaunchedEffect(Unit) {
        val all = runCatching { api.announcements() }.getOrDefault(emptyList())
        deck = all.filter { AnnouncementSeen.isDue(context, it) }
    }
    LaunchedEffect(deck, quiet) {
        if (picked || quiet || deck.isEmpty()) return@LaunchedEffect
        delay(400)
        picked = true
        deck.forEach { AnnouncementSeen.mark(context, it) }
        visible.targetState = true
    }
    if (!picked || deck.isEmpty()) return
    if (visible.isIdle && !visible.currentState && !visible.targetState) {
        AnnouncementOverlay.showing = false
        return
    }

    // The deck's position as a fractional card index: dragging moves it continuously, a spring
    // settles it on a card. Every card's transform is read from it in the draw phase.
    var pos by remember { mutableFloatStateOf(0f) }
    var settle by remember { mutableStateOf<Job?>(null) }
    val index by remember { derivedStateOf { pos.roundToInt().coerceIn(0, deck.lastIndex) } }
    fun goTo(target: Int, velocity: Float = 0f) {
        settle?.cancel()
        settle = scope.launch {
            animate(pos, target.coerceIn(0, deck.lastIndex).toFloat(), velocity, spring(dampingRatio = 0.86f, stiffness = 260f)) { v, _ -> pos = v }
        }
    }
    val current = deck[index]
    fun close(reason: String) {
        if (!visible.targetState) return
        if (reason == "dismiss") scope.launch { runCatching { api.announcementEvent(current.id, "dismiss") } }
        visible.targetState = false
    }
    // One view event per card, when it comes to the front.
    val viewed = remember { mutableSetOf<String>() }
    LaunchedEffect(index) {
        val a = deck.getOrNull(index) ?: return@LaunchedEffect
        if (viewed.add(a.id)) runCatching { api.announcementEvent(a.id, "view") }
    }

    SideEffect { AnnouncementOverlay.showing = visible.targetState }
    DisposableEffect(Unit) { onDispose { AnnouncementOverlay.showing = false } }
    Dialog(
        onDismissRequest = { if (current.dismissible) close("dismiss") },
        properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false),
    ) {
        val window = (LocalView.current.parent as? DialogWindowProvider)?.window
        SideEffect {
            window?.setDimAmount(0f)
            // Real blur of the app behind (Android 12+); older phones get the darker scrim only.
            if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                window?.addFlags(WindowManager.LayoutParams.FLAG_BLUR_BEHIND)
                window?.attributes = window?.attributes?.apply { blurBehindRadius = 40 }
            }
        }
        Box(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
            AnimatedVisibility(visible, enter = fadeIn(tween(220)), exit = fadeOut(tween(200))) {
                Box(
                    Modifier
                        .fillMaxSize()
                        .background(Color.Black.copy(alpha = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) 0.42f else 0.7f))
                        .clickable(remember { MutableInteractionSource() }, indication = null) {
                            if (current.dismissible) close("dismiss")
                        },
                )
            }
            AnimatedVisibility(
                visible,
                enter = scaleIn(spring(dampingRatio = 0.78f, stiffness = Spring.StiffnessMediumLow), initialScale = 0.9f) +
                    fadeIn(tween(180)),
                exit = scaleOut(tween(200), targetScale = 0.94f) + fadeOut(tween(200)),
            ) {
                Column(
                    Modifier.systemBarsPadding().padding(vertical = 24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(20.dp),
                ) {
                    var widthPx by remember { mutableFloatStateOf(1f) }
                    val drag = rememberDraggableState { delta ->
                        pos = (pos - delta / widthPx).coerceIn(-0.2f, deck.lastIndex + 0.2f)
                    }
                    Box(
                        Modifier
                            .widthIn(max = 460.dp)
                            .padding(horizontal = 18.dp)
                            // Room above the front card for the ones peeking behind it.
                            .padding(top = if (deck.size > 1) 30.dp else 0.dp)
                            .weight(1f, fill = false)
                            .aspectRatio(3f / 4f, matchHeightConstraintsFirst = true)
                            .onSizeChanged { widthPx = it.width.toFloat().coerceAtLeast(1f) }
                            .draggable(
                                state = drag,
                                orientation = Orientation.Horizontal,
                                enabled = deck.size > 1,
                                onDragStarted = { settle?.cancel() },
                                onDragStopped = { velocityPx ->
                                    // Cards per second, positive = towards the next card.
                                    val v = -velocityPx / widthPx
                                    val target = when {
                                        v > 0.8f -> ceil(pos).toInt()
                                        v < -0.8f -> floor(pos).toInt()
                                        else -> pos.roundToInt()
                                    }
                                    goTo(target, v)
                                },
                            ),
                    ) {
                        // Drawn last-to-first: lower cards (already passed) sit on top as they slide
                        // away, the front card above the ones still waiting behind it.
                        for (i in deck.indices.reversed()) {
                            val a = deck[i]
                            key(a.id) {
                                AnnouncementCard(
                                    a = a,
                                    modifier = Modifier
                                        .fillMaxSize()
                                        .graphicsLayer {
                                            val rel = i - pos
                                            transformOrigin = TransformOrigin(0.5f, 0f)
                                            if (rel < 0f) {
                                                translationX = size.width * 1.12f * rel
                                                rotationZ = 7f * rel
                                                alpha = (1f + rel).coerceIn(0f, 1f)
                                            } else {
                                                val depth = rel.coerceAtMost(3f)
                                                translationY = -depth * 15.dp.toPx()
                                                val scale = 1f - depth * 0.055f
                                                scaleX = scale
                                                scaleY = scale
                                                alpha = if (depth <= 1f) 1f else (1f - (depth - 1f) * 0.5f).coerceIn(0f, 1f)
                                            }
                                        },
                                    dim = { (i - pos).coerceIn(0f, 1f) },
                                    onCta = { link ->
                                        scope.launch { runCatching { api.announcementEvent(a.id, "click") } }
                                        close("click")
                                        onLink(link)
                                    },
                                )
                            }
                        }
                    }
                    if (deck.size > 1) {
                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                            deck.indices.forEach { i ->
                                val on = i == index
                                Box(
                                    Modifier
                                        .height(8.dp)
                                        .width(if (on) 24.dp else 8.dp)
                                        .clip(CircleShape)
                                        .background(Color.White.copy(alpha = if (on) 1f else 0.4f))
                                        .clickable { goTo(i) },
                                )
                            }
                        }
                    }
                    CloseRing(
                        seconds = current.autoCloseSeconds,
                        key = "${current.id}-$index",
                        ringColor = if (current.theme == "dark") Color(0xFFFFC929) else (THEMES[current.theme] ?: THEMES.getValue("accent")).bg,
                        onClose = { close("dismiss") },
                        onTimeout = {
                            if (index < deck.lastIndex) goTo(index + 1) else close("timeout")
                        },
                    )
                }
            }
        }
    }
}

/**
 * The card: an image fills the width with any text laid over its bottom-left on a scrim; a
 * text-only notice is a tall themed poster (4:5) with room on every side. Title is optional.
 */
@Composable
private fun AnnouncementCard(a: Announcement, modifier: Modifier = Modifier, dim: () -> Float = { 0f }, onCta: (String) -> Unit) {
    val t = THEMES[a.theme] ?: THEMES.getValue("accent")
    val (icon, label) = when (a.kind) {
        "promo" -> Icons.Rounded.Campaign to "PROMO"
        "deal" -> Icons.Rounded.LocalOffer to "DEAL"
        "celebration" -> Icons.Rounded.Celebration to "CELEBRATION"
        "update" -> Icons.Rounded.AutoAwesome to "WHAT'S NEW"
        else -> Icons.Rounded.Notifications to "NOTICE"
    }
    val link = a.linkUrl
    val cta = a.ctaLabel
    val image = a.imageUrl
    val hasText = a.title != null || a.body != null || (link != null && cta != null)
    // No button: the whole card opens the link.
    val cardTap = if (link != null && cta == null) Modifier.clickable { onCta(link) } else Modifier
    val ink = if (image != null) Color.White else t.ink

    val texts: @Composable () -> Unit = {
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            a.title?.let {
                Text(it, color = ink, fontSize = 27.sp, lineHeight = 30.sp, fontWeight = FontWeight.ExtraBold)
            }
            a.body?.let { Text(it, color = ink.copy(alpha = 0.9f), fontSize = 15.sp, lineHeight = 20.sp) }
            if (link != null && cta != null) {
                Box(
                    Modifier
                        .padding(top = 8.dp)
                        .height(44.dp)
                        .clip(CircleShape)
                        .background(if (image != null) Color.White else t.ctaBg)
                        .clickable { onCta(link) }
                        .padding(horizontal = 22.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Text(cta, color = if (image != null) INK else t.ctaInk, fontSize = 15.sp, fontWeight = FontWeight.Bold)
                }
            }
        }
    }

    Box(
        modifier
            .clip(RoundedCornerShape(30.dp))
            .background(if (image != null) INK else t.bg)
            .then(cardTap)
            // Taps on the card never fall through to the scrim.
            .clickable(remember { MutableInteractionSource() }, indication = null) {},
    ) {
        if (image != null) {
            AsyncImage(
                model = resolveMediaUrl(image),
                contentDescription = a.title,
                contentScale = ContentScale.Crop,
                modifier = Modifier.fillMaxSize(),
            )
            if (hasText) {
                Box(
                    Modifier
                        .align(Alignment.BottomStart)
                        .fillMaxWidth()
                        .background(
                            Brush.verticalGradient(
                                listOf(Color.Transparent, Color.Black.copy(alpha = 0.5f), Color.Black.copy(alpha = 0.85f)),
                            ),
                        )
                        .padding(start = 22.dp, end = 22.dp, top = 72.dp, bottom = 22.dp),
                ) { texts() }
            }
        } else {
            Box(Modifier.fillMaxSize().padding(28.dp)) {
                Icon(
                    icon,
                    null,
                    tint = t.ink.copy(alpha = 0.14f),
                    modifier = Modifier.align(Alignment.TopEnd).size(112.dp),
                )
                Row(
                    Modifier
                        .align(Alignment.TopStart)
                        .clip(CircleShape)
                        .background(Color.Black.copy(alpha = 0.1f))
                        .padding(horizontal = 12.dp, vertical = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Icon(icon, null, tint = t.ink, modifier = Modifier.size(14.dp))
                    Text(label, color = t.ink, fontSize = 11.sp, fontWeight = FontWeight.Bold, letterSpacing = 0.6.sp)
                }
                Box(Modifier.align(Alignment.BottomStart)) { texts() }
            }
        }
        // Cards waiting behind read as "behind": a veil that lifts as one comes to the front.
        Box(Modifier.fillMaxSize().graphicsLayer { alpha = dim() }.background(Color.Black.copy(alpha = 0.34f)))
    }
}

/** Close button whose outer ring drains over [seconds]; at zero it closes the card. */
@Composable
private fun CloseRing(
    seconds: Int,
    key: String,
    ringColor: Color,
    onClose: () -> Unit,
    onTimeout: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val progress = remember(key) { Animatable(1f) }
    if (seconds > 0) {
        LaunchedEffect(key, seconds) {
            progress.animateTo(0f, tween(seconds * 1000, easing = LinearEasing))
            onTimeout()
        }
    }
    Box(
        modifier
            .size(56.dp)
            .clip(CircleShape)
            .background(Color.White.copy(alpha = 0.12f))
            .clickable(onClick = onClose)
            .semantics { contentDescription = if (seconds > 0) "Close, closes by itself in $seconds seconds" else "Close" },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(52.dp)) {
            val stroke = 3.dp.toPx()
            drawCircle(Color.White.copy(alpha = 0.22f), style = Stroke(stroke))
            if (seconds > 0) {
                drawArc(
                    color = ringColor,
                    startAngle = -90f,
                    sweepAngle = 360f * progress.value,
                    useCenter = false,
                    style = Stroke(stroke, cap = StrokeCap.Round),
                )
            }
        }
        Icon(Icons.Rounded.Close, null, tint = Color.White, modifier = Modifier.size(26.dp))
    }
}
