package com.pikzu.feature.feed

import androidx.compose.runtime.derivedStateOf
import androidx.annotation.OptIn
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameMillis
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.semantics.ProgressBarRangeInfo
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.progressBarRangeInfo
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.setProgress
import androidx.compose.ui.unit.dp
import androidx.media3.common.C
import androidx.media3.common.util.UnstableApi
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.SeekParameters
import com.pikzu.core.designsystem.glass
import java.util.Locale
import kotlin.math.roundToLong
import kotlinx.coroutines.isActive

/** Playback position for a scrub [fraction] of a [durationMs] clip, clamped to the clip. */
fun scrubPositionMs(fraction: Float, durationMs: Long): Long =
    if (durationMs <= 0) 0 else (fraction.coerceIn(0f, 1f) * durationMs).roundToLong()

/** 0..1 progress; 0 while the duration is still unknown. */
fun progressFraction(positionMs: Long, durationMs: Long): Float =
    if (durationMs <= 0) 0f else (positionMs.toFloat() / durationMs).coerceIn(0f, 1f)

/** "0:07" — always Latin digits, whatever the device locale. */
fun formatClock(ms: Long): String {
    val seconds = ms.coerceAtLeast(0) / 1000
    return String.format(Locale.ROOT, "%d:%02d", seconds / 60, seconds % 60)
}

private fun ExoPlayer.knownDuration(): Long = duration.takeIf { it != C.TIME_UNSET && it > 0 } ?: 0L

/**
 * Seekable progress line under the clip. Hairline at rest; touch or drag it and it thickens, shows a
 * thumb and a "0:07 / 0:15" bubble, and the video follows the finger (fast keyframe seeks while
 * dragging, an exact seek on release). Progress is read in the draw phase, so playback does not
 * recompose the feed every frame.
 */
@OptIn(UnstableApi::class)
@Composable
internal fun Scrubber(player: ExoPlayer, onScrubbing: (Boolean) -> Unit, modifier: Modifier = Modifier) {
    var progress by remember { mutableFloatStateOf(0f) }
    var drag by remember { mutableStateOf<Float?>(null) }
    LaunchedEffect(player) {
        while (isActive) {
            withFrameMillis { }
            // Quantised to ~2 px steps: the state only changes (and the feed only redraws) when
            // the hairline visibly moves, not on every display frame.
            if (drag == null) progress = (progressFraction(player.currentPosition, player.knownDuration()) * 600).toInt() / 600f
        }
    }
    val dragging = drag != null
    // Accessibility hears 5 % steps, not 60 updates a second (which re-sent semantics every frame).
    val spoken by remember { derivedStateOf { (progress * 20).toInt() / 20f } }
    val thickness by animateDpAsState(if (dragging) 6.dp else 2.5.dp, label = "scrubThickness")

    fun begin(fraction: Float) {
        drag = fraction
        player.setSeekParameters(SeekParameters.CLOSEST_SYNC)
        player.seekTo(scrubPositionMs(fraction, player.knownDuration()))
        onScrubbing(true)
    }

    fun end() {
        val fraction = drag ?: return
        player.setSeekParameters(SeekParameters.EXACT)
        player.seekTo(scrubPositionMs(fraction, player.knownDuration()))
        progress = fraction
        drag = null
        onScrubbing(false)
    }

    Column(modifier.fillMaxWidth(), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(6.dp)) {
        AnimatedVisibility(dragging, enter = fadeIn() + scaleIn(initialScale = 0.9f), exit = fadeOut() + scaleOut(targetScale = 0.9f)) {
            val position = scrubPositionMs(drag ?: progress, player.knownDuration())
            Text(
                "${formatClock(position)} / ${formatClock(player.knownDuration())}",
                color = Color.White,
                style = MaterialTheme.typography.titleMedium,
                modifier = Modifier.glass().padding(horizontal = 14.dp, vertical = 6.dp),
            )
        }
        Box(
            Modifier
                .fillMaxWidth()
                .height(28.dp)
                .pointerInput(player) {
                    detectHorizontalDragGestures(
                        onDragStart = { begin((it.x / size.width).coerceIn(0f, 1f)) },
                        onHorizontalDrag = { change, _ ->
                            change.consume()
                            val fraction = (change.position.x / size.width).coerceIn(0f, 1f)
                            drag = fraction
                            player.seekTo(scrubPositionMs(fraction, player.knownDuration()))
                        },
                        onDragEnd = { end() },
                        onDragCancel = { end() },
                    )
                }
                .pointerInput(player) {
                    detectTapGestures { offset ->
                        begin((offset.x / size.width).coerceIn(0f, 1f))
                        end()
                    }
                }
                .semantics {
                    contentDescription = "Video position"
                    progressBarRangeInfo = ProgressBarRangeInfo(spoken, 0f..1f)
                    setProgress { target ->
                        player.seekTo(scrubPositionMs(target, player.knownDuration()))
                        true
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            Canvas(Modifier.fillMaxWidth().height(14.dp)) {
                val y = size.height / 2
                val stroke = thickness.toPx()
                val at = size.width * (drag ?: progress)
                drawLine(Color.White.copy(alpha = 0.28f), Offset(0f, y), Offset(size.width, y), stroke, StrokeCap.Round)
                drawLine(Color.White, Offset(0f, y), Offset(at, y), stroke, StrokeCap.Round)
                if (drag != null) drawCircle(Color.White, radius = 7.dp.toPx(), center = Offset(at, y))
            }
        }
    }
}
