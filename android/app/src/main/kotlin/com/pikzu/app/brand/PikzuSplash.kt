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
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.withTransform
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.platform.LocalContext
import kotlinx.coroutines.delay
import kotlin.math.PI
import kotlin.math.min
import kotlin.math.pow
import kotlin.math.sin

/*
 * Pikzu animated splash: each piece of the Split P has its own motion.
 *   stem  (0–420 ms)     grows up from its base
 *   bowl  (250–810 ms)   swings open on its hinge like a door
 *   play  (650–1030 ms)  pops in, then "presses" at 1150 ms
 *   heel  (850–1310 ms)  eases into place from its corner (orange)
 *   mark rises and settles, "pikzu" fades in below (1200–1800 ms); the orange i-dot pops in last (1580 ms)
 * Size: the mark is 26% of the screen width; the wordmark is 1.55x the mark's width; both are centred as one group.
 * Same timeline as pikzu-splash-1080x1920.mp4 (layout units are 1080-wide). Solid Pikzu Black background.
 */

private val Black = Color(0xFF0B0B0D)
private val Orange = Color(0xFFFF6A1A)
private val White = Color.White
private const val TOTAL_MS = 2200f
private const val PI_F = PI.toFloat()

private fun clamp01(x: Float) = x.coerceIn(0f, 1f)
private fun prog(t: Float, start: Float, duration: Float) = clamp01((t - start) / duration)
private fun easeOutCubic(p: Float) = 1f - (1f - p).pow(3)
private fun easeOutBack(p: Float, s: Float = 1.7f): Float { val q = p - 1f; return 1f + (s + 1f) * q * q * q + s * q * q }

private class SplashPaths(
    val stem: Path, val bowl: Path, val play: Path, val heel: Path,
    val wordmark: List<Path>, val wordmarkRing: Path, val dot: Path,
)

@Composable
fun PikzuSplash(modifier: Modifier = Modifier, showWordmark: Boolean = true, onFinished: () -> Unit) {
    val context = LocalContext.current
    val reduceMotion = remember {
        Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) == 0f
    }
    val time = remember { Animatable(if (reduceMotion) TOTAL_MS else 0f) }
    val paths = remember {
        fun p(d: String) = PathParser().parsePathString(d).toPath()
        SplashPaths(
            p(PikzuLogoPaths.STEM), p(PikzuLogoPaths.BOWL), p(PikzuLogoPaths.PLAY), p(PikzuLogoPaths.HEEL),
            PikzuLogoPaths.WORDMARK_SOLID.map { p(it) },
            p(PikzuLogoPaths.WORDMARK_RING).apply { fillType = PathFillType.EvenOdd },
            p(PikzuLogoPaths.WORDMARK_DOT),
        )
    }
    LaunchedEffect(Unit) {
        if (reduceMotion) delay(400) else time.animateTo(TOTAL_MS, tween(TOTAL_MS.toInt(), easing = LinearEasing))
        onFinished()
    }
    Canvas(modifier.fillMaxSize()) { drawSplash(time.value, paths, showWordmark) }
}

private const val MARK_H_FRAC = 0.28f   // mark height as a fraction of screen width (kit 0.26, a touch bigger)
private const val WM_TO_MARK = 1.55f    // wordmark width relative to the mark's width
private const val GAP_FRAC = 0.2f       // gap between mark and wordmark, in mark heights
private const val FINAL_SCALE = 0.88f

private fun DrawScope.drawSplash(t: Float, p: SplashPaths, showWordmark: Boolean) {
    drawRect(Black)
    val ref = min(size.width, size.height * 0.5625f)            // width of a 9:16 frame that fits the screen
    val markHFull = ref * MARK_H_FRAC
    val markUnits = PikzuLogoPaths.MARK_BOTTOM - PikzuLogoPaths.MARK_TOP   // 204
    val markWidthUnits = 128f
    val ws = WM_TO_MARK * (markWidthUnits / markUnits * markHFull * FINAL_SCALE) / (PikzuLogoPaths.WORDMARK_WIDTH - 10f)
    val wmH = 216f * ws
    val gap = GAP_FRAC * markHFull
    val markFinal = markHFull * FINAL_SCALE
    val stackH = markFinal + gap + wmH
    val dyFinal = -(gap + wmH) / 2f
    val wmTop = size.height / 2f - stackH / 2f + markFinal + gap

    val move = easeOutCubic(prog(t, 1200f, 550f))
    val k = markHFull / markUnits * (1f - (1f - FINAL_SCALE) * move)
    val cx = size.width / 2f
    val cy = size.height / 2f + dyFinal * move
    val hx = PikzuLogoPaths.CENTER_X; val hy = PikzuLogoPaths.CENTER_Y

    withTransform({ translate(cx - 128f * k, cy - 128f * k); scale(k, k, pivot = Offset.Zero) }) {
        // stem: grows up from its base
        val ps = prog(t, 0f, 420f)
        if (ps > 0f) withTransform({ scale(1f, easeOutCubic(ps).coerceAtLeast(0.001f), pivot = Offset(0f, PikzuLogoPaths.STEM_BOTTOM)) }) {
            drawPath(p.stem, White, alpha = clamp01(ps * 3f))
        }
        // bowl: swings open on its hinge
        val pb = prog(t, 250f, 560f)
        if (pb > 0f) withTransform({ rotate(-180f * (1f - easeOutBack(pb, 1.2f)), pivot = Offset(hx, hy)) }) {
            drawPath(p.bowl, White)
        }
        // play: pops in (drawn in the background colour = the cut-out), then presses
        val pp = prog(t, 650f, 380f)
        val press = prog(t, 1150f, 260f)
        val playScale = easeOutBack(pp, 1.6f) * (1f - 0.12f * sin(PI_F * press))
        if (playScale > 0f) withTransform({ scale(playScale, playScale, pivot = Offset(hx + 8f, hy)) }) {
            drawPath(p.play, Black)
        }
        // heel: eases in from its corner
        val ph = prog(t, 850f, 460f)
        val heelScale = easeOutBack(ph, 1.5f)
        if (ph > 0f && heelScale > 0f) withTransform({
            rotate(30f * (1f - easeOutCubic(ph)), pivot = Offset(hx, PikzuLogoPaths.HEEL_TOP))
            scale(heelScale, heelScale, pivot = Offset(hx, PikzuLogoPaths.HEEL_TOP))
        }) { drawPath(p.heel, Orange, alpha = clamp01(ph * 4f)) }
    }

    if (showWordmark) {
        val a = easeOutCubic(prog(t, 1300f, 420f))
        if (a > 0f) {
            val wmWidth = (PikzuLogoPaths.WORDMARK_WIDTH - 10f) * ws
            val dy = 24f * (ref / 1080f) * (1f - easeOutCubic(prog(t, 1300f, 500f)))
            withTransform({
                translate(size.width / 2f - wmWidth / 2f - 5f * ws, wmTop - 14f * ws + dy)
                scale(ws, ws, pivot = Offset.Zero)
            }) {
                p.wordmark.forEach { drawPath(it, White, alpha = a) }
                drawPath(p.wordmarkRing, White, alpha = a)
                val ds = easeOutBack(prog(t, 1580f, 340f), 1.8f)
                if (ds > 0f) withTransform({ scale(ds, ds, pivot = Offset(PikzuLogoPaths.DOT_PIVOT_X, PikzuLogoPaths.DOT_PIVOT_Y)) }) {
                    drawPath(p.dot, Orange)
                }
            }
        }
    }
}
