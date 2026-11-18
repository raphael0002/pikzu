package com.pikzu.app.brand

import android.provider.Settings
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/*
 * Pikzu animated splash: each icon in the logo has its own motion.
 *   play  (0–500 ms)   pops in from the left, then "presses" at 1150 ms
 *   cart  (130–750 ms) rolls in from the right, tilts and settles, then hops twice at 1250 ms
 *   chat  (260–780 ms) springs up from below with a wobble, then wiggles at 1350 ms ("new message")
 *   heart (390–890 ms) pops in, then beats twice at 1000 ms
 *   symbol moves up and the "pikzu" wordmark fades in (950–1500 ms)
 * The timeline matches pikzu-splash-1080x1920.mp4 exactly (layout units are 1080-wide).
 */

// Dark splash: white marks on a night gradient, lilac glow and dot.
private val Ink = Color.White
private val Lilac = Color(0xFF7C6CFF)
private val Glow = Color(0xFF9B8CFF)
private const val TOTAL_MS = 2000f          // animation ends ~1500 ms; short hold, then onFinished()
private const val PI_F = PI.toFloat()

private val PIVOTS = mapOf("play" to (49f to 49f), "cart" to (48f to 54f), "chat" to (49f to 51f), "heart" to (49f to 55f))

private data class IconState(val tx: Float, val ty: Float, val scale: Float, val rotation: Float, val alpha: Float)

private fun clamp01(x: Float) = x.coerceIn(0f, 1f)
private fun prog(t: Float, start: Float, duration: Float) = clamp01((t - start) / duration)
private fun easeOutCubic(p: Float) = 1f - (1f - p).pow(3)
private fun easeOutBack(p: Float, s: Float = 1.9f): Float { val q = p - 1f; return 1f + (s + 1f) * q * q * q + s * q * q }
private fun easeInOut(p: Float) = 0.5f - 0.5f * cos(PI_F * p)

private fun iconState(name: String, t: Float): IconState = when (name) {
    "play" -> {
        val p = prog(t, 0f, 500f)
        val press = prog(t, 1150f, 300f)
        IconState(-24f * (1 - easeOutCubic(p)), 0f, easeOutBack(p) * (1 - 0.12f * sin(PI_F * press)), 0f, clamp01(p * 3))
    }
    "cart" -> {
        val p = prog(t, 130f, 620f)
        val hop = prog(t, 1250f, 360f)
        IconState(90f * (1 - easeOutCubic(p)), -8f * abs(sin(2 * PI_F * hop)) * (1 - hop), 1f, 16f * (1 - easeOutBack(p)), clamp01(p * 4))
    }
    "chat" -> {
        val p = prog(t, 260f, 520f)
        val e = easeOutBack(p)
        val wiggle = prog(t, 1350f, 300f)
        IconState(0f, 46f * (1 - easeOutCubic(p)), 0.4f + 0.6f * e, 10f * (1 - e) - 6f * sin(2 * PI_F * wiggle) * (1 - wiggle), clamp01(p * 4))
    }
    else -> { // heart
        val p = prog(t, 390f, 500f)
        val beat = prog(t, 1000f, 500f)
        var s = easeOutBack(p, 2.2f)
        if (beat < 0.4f) s *= 1 + 0.18f * sin(PI_F * beat / 0.4f)
        else if (beat >= 0.5f && beat < 0.85f) s *= 1 + 0.09f * sin(PI_F * (beat - 0.5f) / 0.35f)
        IconState(0f, 0f, s, 0f, clamp01(p * 4))
    }
}

@Composable
fun PikzuSplash(
    modifier: Modifier = Modifier,
    showWordmark: Boolean = true,
    onFinished: () -> Unit,
) {
    val context = LocalContext.current
    val reduceMotion = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val time = remember { Animatable(if (reduceMotion) TOTAL_MS else 0f) }
    val icons = remember {
        listOf(
            "play" to PikzuLogoPaths.PLAY, "cart" to PikzuLogoPaths.CART,
            "chat" to PikzuLogoPaths.CHAT, "heart" to PikzuLogoPaths.HEART,
        ).map { (name, d) -> name to PathParser().parsePathString(d).toPath() }
    }
    val wordmark = remember { PathParser().parsePathString(PikzuLogoPaths.WORDMARK).toPath() }
    val wordmarkDot = remember { PathParser().parsePathString(PikzuLogoPaths.WORDMARK_DOT).toPath() }

    LaunchedEffect(Unit) {
        if (reduceMotion) delay(400) else time.animateTo(TOTAL_MS, tween(TOTAL_MS.toInt(), easing = LinearEasing))
        onFinished()
    }

    Canvas(modifier.fillMaxSize()) {
        drawSplash(time.value, icons, if (showWordmark) wordmark else null, wordmarkDot)
    }
}

private fun DrawScope.drawSplash(t: Float, icons: List<Pair<String, Path>>, wordmark: Path?, dot: Path) {
    // Background: white -> mist gradient with a lilac glow bottom-left (same as the app icon).
    drawRect(Brush.linearGradient(listOf(Color(0xFF0C0B10), Color(0xFF15131D), Color(0xFF241D3A)), Offset.Zero, Offset(size.width * 0.6f, size.height)))
    val u = min(size.width, size.height * 0.5625f) / 1080f            // 1 unit = 1px of the 1080-wide reference
    val glow = 0.9f * easeInOut(prog(t, 0f, 900f))
    val glowCenter = Offset(size.width * 0.18f, size.height * 0.92f)
    drawCircle(Brush.radialGradient(listOf(Glow.copy(alpha = 0.55f * glow), Glow.copy(alpha = 0f)), glowCenter, 810f * u), 810f * u, glowCenter)

    val move = easeOutCubic(prog(t, 950f, 500f))
    val k = 442f * u / 256f * (1 - 0.18f * move)
    val cx = size.width / 2f
    val cy = size.height / 2f - 150f * u * move

    withTransform({ translate(cx - 128f * k, cy - 128f * k); scale(k, k, pivot = Offset.Zero) }) {
        for ((name, path) in icons) {
            val s = iconState(name, t)
            if (s.alpha <= 0f || s.scale <= 0f) continue
            val (x, y) = PikzuLogoPaths.CELLS.getValue(name)
            val (px, py) = PIVOTS.getValue(name)
            withTransform({
                translate(x + px + s.tx, y + py + s.ty)
                rotate(s.rotation, pivot = Offset.Zero)
                scale(s.scale, s.scale, pivot = Offset.Zero)
                translate(-px, -py)
            }) { drawPath(path, Ink, alpha = s.alpha) }
        }
    }

    if (wordmark != null) {
        val a = prog(t, 1050f, 400f)
        if (a > 0f) {
            val ws = 0.62f * 442f * u / 256f
            val wmWidth = (PikzuLogoPaths.WORDMARK_WIDTH - 10f) * ws
            val dy = 40f * u * (1 - easeOutCubic(prog(t, 1050f, 450f)))
            withTransform({
                translate(size.width / 2f - wmWidth / 2f - 5f * ws, size.height / 2f + 150f * u + dy)
                scale(ws, ws, pivot = Offset.Zero)
            }) {
                drawPath(wordmark, Ink, alpha = a)
                drawPath(dot, Lilac, alpha = a)
            }
        }
    }
}
