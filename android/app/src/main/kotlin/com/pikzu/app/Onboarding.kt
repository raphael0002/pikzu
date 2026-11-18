package com.pikzu.app

import com.pikzu.core.designsystem.PikzuWordmark
import android.content.Context
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.keyframes
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.grid.GridCells
import androidx.compose.foundation.lazy.grid.LazyVerticalGrid
import androidx.compose.foundation.lazy.grid.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Favorite
import androidx.compose.material.icons.rounded.Flag
import androidx.compose.material.icons.rounded.KeyboardArrowDown
import androidx.compose.material.icons.rounded.KeyboardArrowUp
import androidx.compose.material.icons.rounded.Share
import androidx.compose.material.icons.rounded.ThumbDown
import androidx.compose.material.icons.rounded.TouchApp
import androidx.compose.material.icons.rounded.VerifiedUser
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.PointerEventPass
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.core.content.edit
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.categoryIcon
import com.pikzu.core.network.Category
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlin.math.roundToInt

/** First-run onboarding state, and interests picked before signing in (sent once signed in). */
object OnboardingPrefs {
    private fun prefs(c: Context) = c.applicationContext.getSharedPreferences("pikzu.onboarding", Context.MODE_PRIVATE)

    fun done(c: Context) = prefs(c).getBoolean("done", false)

    fun finish(c: Context) = prefs(c).edit { putBoolean("done", true) }

    fun savePicks(c: Context, interests: List<String>) = prefs(c).edit { putString("interests", interests.joinToString(",")) }

    private fun pending(c: Context): List<String> =
        prefs(c).getString("interests", "").orEmpty().split(',').filter(String::isNotBlank)

    /** Sends picked interests once the user is signed in; keeps them for later otherwise. */
    suspend fun sync(c: Context, api: PikzuApi) {
        val picks = pending(c).ifEmpty { return }
        apiCall { api.setInterests(picks) }.onSuccess { prefs(c).edit { remove("interests") } }
    }
}

private val Night = Brush.verticalGradient(listOf(Color(0xFF0C0B10), Color(0xFF1C1630), Color(0xFF2A2140)))

// ---- 1. Interests: full screen, before the feed ------------------------------------------------

/** "What are you into?": a full-screen grid of category tiles that cascade in. Skippable. */
@Composable
fun InterestsOnboarding(api: PikzuApi, context: Context, onDone: () -> Unit) {
    var categories by remember { mutableStateOf<List<Category>>(emptyList()) }
    var picked by rememberSaveable { mutableStateOf(listOf<String>()) }
    val scope = rememberCoroutineScope()
    val haptics = LocalHapticFeedback.current
    LaunchedEffect(Unit) { categories = apiCall { api.categories() }.getOrDefault(emptyList()) }
    fun done() {
        OnboardingPrefs.savePicks(context, picked)
        scope.launch { OnboardingPrefs.sync(context, api) }
        onDone()
    }

    Box(Modifier.fillMaxSize().background(Night)) {
        Column(Modifier.fillMaxSize().statusBarsPadding().navigationBarsPadding().padding(horizontal = 20.dp)) {
            Row(Modifier.fillMaxWidth().padding(top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
                PikzuWordmark(height = 26.dp, tint = Color.White)
                Spacer(Modifier.weight(1f))
                TextButton(onClick = ::done) { Text("Skip", color = Color.White.copy(alpha = 0.7f)) }
            }
            Spacer(Modifier.height(20.dp))
            Text("What are you into?", color = Color.White, style = MaterialTheme.typography.displaySmall, fontWeight = FontWeight.Bold)
            Spacer(Modifier.height(8.dp))
            Text(
                "Pick a few. Your feed starts with real videos of these, filmed by the people selling them.",
                color = Color.White.copy(alpha = 0.72f),
                style = MaterialTheme.typography.bodyLarge,
            )
            Spacer(Modifier.height(20.dp))
            LazyVerticalGrid(
                GridCells.Fixed(2),
                Modifier.weight(1f),
                horizontalArrangement = Arrangement.spacedBy(10.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
                contentPadding = PaddingValues(bottom = 16.dp),
            ) {
                itemsIndexed(categories, key = { _, c -> c.slug }) { i, c ->
                    val on = c.slug in picked
                    InterestTile(c, on, delayMs = i * 40) {
                        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                        picked = if (on) picked - c.slug else picked + c.slug
                    }
                }
            }
            PikzuButton(
                when (picked.size) {
                    0 -> "Start watching"
                    else -> "Show my feed · ${picked.size}"
                },
                ::done,
                Modifier.padding(vertical = 12.dp),
                style = PikzuButtonStyle.Marigold,
            )
        }
    }
}

@Composable
private fun InterestTile(category: Category, selected: Boolean, delayMs: Int, onClick: () -> Unit) {
    val appear = remember { Animatable(0f) }
    LaunchedEffect(Unit) {
        delay(delayMs.toLong())
        appear.animateTo(1f, spring(dampingRatio = 0.7f, stiffness = 320f))
    }
    val press by animateFloatAsState(if (selected) 0.97f else 1f, spring(dampingRatio = 0.45f, stiffness = 500f), label = "pick")
    val accent = Pikzu.colors.marigold
    val shape = RoundedCornerShape(18.dp)
    // Compact row: icon disc, name, check. Two per line.
    Row(
        Modifier
            .graphicsLayer {
                alpha = appear.value.coerceIn(0f, 1f)
                translationY = (1f - appear.value) * 24f
                scaleX = press
                scaleY = press
            }
            .height(60.dp)
            .clip(shape)
            .background(if (selected) accent.copy(alpha = 0.18f) else Color.White.copy(alpha = 0.06f))
            .border(BorderStroke(if (selected) 1.5.dp else 1.dp, if (selected) accent else Color.White.copy(alpha = 0.1f)), shape)
            .pointerInput(selected) { detectTapGestures(onTap = { onClick() }) }
            .padding(horizontal = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        Box(
            Modifier.size(36.dp).clip(CircleShape).background(if (selected) accent else Color.White.copy(alpha = 0.1f)),
            contentAlignment = Alignment.Center,
        ) {
            Icon(categoryIcon(category.slug), null, Modifier.size(20.dp), tint = if (selected) Pikzu.colors.onMarigold else Color.White)
        }
        Text(
            category.name.en,
            Modifier.weight(1f),
            color = Color.White,
            style = MaterialTheme.typography.labelLarge,
            maxLines = 2,
            overflow = TextOverflow.Ellipsis,
        )
        AnimatedVisibility(selected, enter = scaleIn(spring(dampingRatio = 0.4f)), exit = scaleOut()) {
            Icon(Icons.Rounded.CheckCircle, null, Modifier.size(20.dp), tint = accent)
        }
    }
}

// ---- 2. Coach marks on the real feed -----------------------------------------------------------

private enum class Coach { Swipe, Save, Hold, Buy }

/**
 * TikTok-style first run on the real app: [content] (the feed) runs underneath and each step
 * asks for the real gesture. The swipe step watches the gesture without taking it, so the feed
 * really moves; double-tap and hold are caught by the overlay (no sign-in prompt mid-tour).
 */
@Composable
fun FeedCoachHost(active: Boolean, onDone: () -> Unit, content: @Composable () -> Unit) {
    var step by rememberSaveable { mutableStateOf(Coach.Swipe) }
    val haptics = LocalHapticFeedback.current
    fun advance() {
        haptics.performHapticFeedback(HapticFeedbackType.Confirm)
        if (step == Coach.Buy) onDone() else step = Coach.entries[step.ordinal + 1]
    }
    val minSwipe = with(LocalDensity.current) { 90.dp.toPx() }
    Box(
        Modifier.fillMaxSize().then(
            if (active && step == Coach.Swipe) {
                // Initial pass and nothing consumed: the feed below still gets the whole swipe.
                Modifier.pointerInput(Unit) {
                    awaitEachGesture {
                        val down = awaitFirstDown(requireUnconsumed = false, pass = PointerEventPass.Initial)
                        var dy = 0f
                        while (true) {
                            val change = awaitPointerEvent(PointerEventPass.Initial).changes.firstOrNull { it.id == down.id } ?: break
                            dy = change.position.y - down.position.y
                            if (!change.pressed) break
                        }
                        if (dy < -minSwipe) advance()
                    }
                }
            } else {
                Modifier
            },
        ),
    ) {
        content()
        if (active) CoachOverlay(step, ::advance, onSkip = onDone)
    }
}

@Composable
private fun CoachOverlay(step: Coach, next: () -> Unit, onSkip: () -> Unit) {
    Box(Modifier.fillMaxSize()) {
        AnimatedContent(
            step,
            transitionSpec = { (fadeIn(tween(320)) + scaleIn(tween(320), initialScale = 0.96f)) togetherWith fadeOut(tween(200)) },
            label = "coach",
        ) { s ->
            when (s) {
                Coach.Swipe -> SwipeCoach()
                Coach.Save -> SaveCoach(next)
                Coach.Hold -> HoldCoach(next)
                Coach.Buy -> BuyCoach(next)
            }
        }
        // Progress and Skip stay put while the steps change.
        Row(
            Modifier.align(Alignment.TopCenter).fillMaxWidth().statusBarsPadding().padding(start = 20.dp, end = 8.dp, top = 52.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Row(Modifier.weight(1f), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Coach.entries.forEach { c ->
                    val w by animateFloatAsState(if (c == step) 28f else 10f, spring(dampingRatio = 0.6f), label = "dot")
                    Box(
                        Modifier.height(4.dp).width(w.dp).clip(CircleShape)
                            .background(if (c.ordinal <= step.ordinal) Color.White else Color.White.copy(alpha = 0.3f)),
                    )
                }
            }
            Surface(onClick = onSkip, shape = CircleShape, color = Color.Black.copy(alpha = 0.35f)) {
                Text("Skip tour", Modifier.padding(horizontal = 14.dp, vertical = 8.dp), color = Color.White, style = MaterialTheme.typography.labelLarge)
            }
        }
    }
}

/** Dim from transparent at the top to dark where the hint text sits, so the feed stays visible. */
private val Scrim = Brush.verticalGradient(0f to Color.Black.copy(alpha = 0.25f), 0.45f to Color.Black.copy(alpha = 0.45f), 1f to Color.Black.copy(alpha = 0.78f))

@Composable
private fun Hint(title: String, body: String, modifier: Modifier = Modifier) {
    // A plain Box, not Surface: Surface swallows touches and the swipe must reach the feed.
    Box(modifier.fillMaxWidth().padding(horizontal = 20.dp).clip(RoundedCornerShape(28.dp)).background(Color(0xE614121A))) {
        Column(Modifier.padding(horizontal = 24.dp, vertical = 20.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(title, color = Color.White, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, textAlign = TextAlign.Center)
            Text(body, color = Color.White.copy(alpha = 0.8f), style = MaterialTheme.typography.bodyLarge, textAlign = TextAlign.Center)
        }
    }
}

@Composable
private fun Hand(modifier: Modifier = Modifier, pressed: Float = 0f) {
    Box(
        modifier.size(96.dp).graphicsLayer {
            val s = 1f - 0.12f * pressed
            scaleX = s
            scaleY = s
        }.clip(CircleShape).background(Color.White.copy(alpha = 0.22f)),
        contentAlignment = Alignment.Center,
    ) { Icon(Icons.Rounded.TouchApp, null, Modifier.size(60.dp), tint = Color.White) }
}

/** Step 1: a hand sweeps up the screen; swiping the real feed moves on. */
@Composable
private fun SwipeCoach() {
    val t by rememberInfiniteTransition(label = "swipe").animateFloat(
        0f,
        1f,
        infiniteRepeatable(tween(1500, easing = FastOutSlowInEasing), RepeatMode.Restart),
        label = "t",
    )
    // Draw-only: no pointer input, so the swipe reaches the feed.
    Box(Modifier.fillMaxSize().background(Scrim)) {
        val travel = with(LocalDensity.current) { 220.dp.toPx() }
        val y = travel * (0.5f - t)
        val fade = if (t < 0.15f) t / 0.15f else if (t > 0.8f) (1f - t) / 0.2f else 1f
        // Trail behind the finger.
        Box(
            Modifier.align(Alignment.Center).offset { IntOffset(0, (y + travel * 0.25f).roundToInt()) }
                .width(10.dp).height(140.dp).graphicsLayer { alpha = fade * 0.8f }.clip(CircleShape)
                .background(Brush.verticalGradient(listOf(Color.White.copy(alpha = 0.7f), Color.Transparent))),
        )
        Hand(Modifier.align(Alignment.Center).offset { IntOffset(0, y.roundToInt()) }.graphicsLayer { alpha = fade })
        Column(
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 150.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
        ) {
            Icon(Icons.Rounded.KeyboardArrowUp, null, Modifier.size(36.dp), tint = Color.White)
            Hint("Swipe up", "Try it now. Every swipe is a new item, filmed by the person selling it.")
        }
    }
}

/** Step 2: the hand taps twice with ripples; a real double-tap pops a heart where you tapped. */
@Composable
private fun SaveCoach(next: () -> Unit) {
    val scope = rememberCoroutineScope()
    var heartAt by remember { mutableStateOf<Offset?>(null) }
    val burst = remember { Animatable(0f) }
    val t by rememberInfiniteTransition(label = "tap").animateFloat(
        0f,
        1f,
        infiniteRepeatable(keyframes { durationMillis = 1600; 0f at 0; 1f at 1600 using LinearEasing }),
        label = "t",
    )
    val tap1 = if (t < 0.12f) t / 0.12f else if (t < 0.24f) (0.24f - t) / 0.12f else 0f
    val tap2 = if (t in 0.3f..0.42f) (t - 0.3f) / 0.12f else if (t in 0.42f..0.54f) (0.54f - t) / 0.12f else 0f
    Box(
        Modifier.fillMaxSize().background(Scrim).pointerInput(Unit) {
            detectTapGestures(onDoubleTap = { at ->
                heartAt = at
                scope.launch {
                    burst.snapTo(0f)
                    burst.animateTo(1f, spring(dampingRatio = 0.4f, stiffness = 300f))
                    delay(450)
                    next()
                }
            })
        },
    ) {
        if (heartAt == null) {
            Box(Modifier.align(Alignment.Center), contentAlignment = Alignment.Center) {
                Ripple(tap1)
                Ripple(tap2)
                Hand(pressed = maxOf(tap1, tap2))
            }
        }
        heartAt?.let { at ->
            val size = 120.dp
            val half = with(LocalDensity.current) { (size / 2).roundToPx() }
            Icon(
                Icons.Rounded.Favorite,
                null,
                Modifier.offset { IntOffset(at.x.roundToInt() - half, at.y.roundToInt() - half) }.size(size)
                    .graphicsLayer {
                        scaleX = burst.value
                        scaleY = burst.value
                        rotationZ = -12f * (1f - burst.value)
                    },
                tint = Color(0xFFFF4D6D),
            )
        }
        Hint(
            "Double-tap to save",
            "Try it now. Saved items live in You › Saved, and we'll tell you when the price drops.",
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 150.dp),
        )
    }
}

@Composable
private fun Ripple(progress: Float) {
    if (progress <= 0f) return
    Box(
        Modifier.size(140.dp).graphicsLayer {
            scaleX = 0.4f + 0.6f * progress
            scaleY = 0.4f + 0.6f * progress
            alpha = 1f - progress * 0.7f
        }.border(3.dp, Color.White.copy(alpha = 0.8f), CircleShape),
    )
}

/** Step 3: press and hold; a ring fills under the finger, then the options appear. */
@Composable
private fun HoldCoach(next: () -> Unit) {
    val scope = rememberCoroutineScope()
    val fill = remember { Animatable(0f) }
    var opened by remember { mutableStateOf(false) }
    val demo by rememberInfiniteTransition(label = "hold").animateFloat(
        0f,
        1f,
        infiniteRepeatable(tween(1400, easing = LinearEasing), RepeatMode.Restart),
        label = "demo",
    )
    val ring = if (opened) 1f else maxOf(fill.value, if (fill.value > 0f) 0f else demo)
    Box(
        Modifier.fillMaxSize().background(Scrim).pointerInput(Unit) {
            detectTapGestures(
                onPress = {
                    if (opened) return@detectTapGestures
                    val job = scope.launch { fill.animateTo(1f, tween(500, easing = LinearEasing)) }
                    val held = tryAwaitRelease()
                    if (fill.value < 1f) {
                        job.cancel()
                        scope.launch { fill.animateTo(0f, tween(150)) }
                    }
                    if (!held) return@detectTapGestures
                },
                onLongPress = {
                    opened = true
                    scope.launch {
                        delay(1300)
                        next()
                    }
                },
            )
        },
    ) {
        Box(Modifier.align(Alignment.Center), contentAlignment = Alignment.Center) {
            Canvas(Modifier.size(130.dp)) {
                drawCircle(Color.White.copy(alpha = 0.18f), style = Stroke(10.dp.toPx()))
                drawArc(Color.White, -90f, 360f * ring, false, style = Stroke(10.dp.toPx(), cap = StrokeCap.Round))
            }
            Hand(pressed = if (opened) 1f else ring)
        }
        Column(
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 150.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            AnimatedVisibility(opened, enter = slideInVertically(spring(dampingRatio = 0.6f)) { it } + fadeIn()) {
                Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    OptionChip(Icons.Rounded.ThumbDown, "Not interested")
                    OptionChip(Icons.Rounded.Share, "Share")
                    OptionChip(Icons.Rounded.Flag, "Report")
                }
            }
            Hint("Press and hold", "Try it now. Hide what you don't like, share an item, or report it.")
        }
    }
}

@Composable
private fun OptionChip(icon: ImageVector, label: String) {
    Surface(shape = CircleShape, color = Color.White) {
        Row(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(icon, null, Modifier.size(18.dp), tint = Color.Black)
            Text(label, color = Color.Black, style = MaterialTheme.typography.labelLarge)
        }
    }
}

/** Step 4: points at the price bar; payments are protected. */
@Composable
private fun BuyCoach(done: () -> Unit) {
    val bob by rememberInfiniteTransition(label = "bob").animateFloat(
        0f,
        1f,
        infiniteRepeatable(tween(700, easing = FastOutSlowInEasing), RepeatMode.Reverse),
        label = "bob",
    )
    // Catches taps so nothing behind opens mid-tour; only the button moves on.
    Box(Modifier.fillMaxSize().background(Scrim).pointerInput(Unit) { detectTapGestures { } }) {
        Column(
            Modifier.align(Alignment.BottomCenter).navigationBarsPadding().padding(bottom = 170.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Box(Modifier.size(64.dp).clip(CircleShape).background(Pikzu.colors.marigold), contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.VerifiedUser, null, Modifier.size(34.dp), tint = Pikzu.colors.onMarigold)
            }
            Hint("Buy safely", "Pay in the app. We hold your money until the item arrives as shown in the video.")
            PikzuButton("Start shopping", done, Modifier.padding(horizontal = 20.dp), style = PikzuButtonStyle.Marigold)
            Icon(
                Icons.Rounded.KeyboardArrowDown,
                null,
                Modifier.size(40.dp).offset { IntOffset(0, (bob * 14.dp.toPx()).roundToInt()) },
                tint = Color.White,
            )
        }
    }
}
