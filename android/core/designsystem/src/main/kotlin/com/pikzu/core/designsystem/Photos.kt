package com.pikzu.core.designsystem

import kotlinx.coroutines.launch
import androidx.compose.ui.input.pointer.util.VelocityTracker
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.geometry.Offset
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.gestures.detectVerticalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.calculateZoom
import androidx.compose.foundation.gestures.calculatePan
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.clickable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.Animatable
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AddAPhoto
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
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
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import coil3.compose.AsyncImage

/** One photo in the sell form: the local pick, its uploaded URL once done, or a failure. */
data class PhotoSlot(val key: String, val local: Any, val url: String? = null, val failed: Boolean = false)

private val Tile = RoundedCornerShape(18.dp)

/**
 * Sell form photo row: picked photos upload immediately (spinner on the tile, tick by removing it),
 * the first one is labelled Cover, any can be removed; the last tile adds more (up to [max]).
 */
@Composable
fun PhotoPickerRow(slots: List<PhotoSlot>, max: Int, onAdd: () -> Unit, onRemove: (PhotoSlot) -> Unit, onRetry: (PhotoSlot) -> Unit) {
    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp), contentPadding = PaddingValues(vertical = 2.dp)) {
        itemsIndexed(slots, key = { _, s -> s.key }) { index, slot ->
            Box(Modifier.animateItem().size(96.dp, 120.dp).clip(Tile).background(MaterialTheme.colorScheme.surfaceContainerHigh)) {
                AsyncImage(slot.url ?: slot.local, null, Modifier.fillMaxSize(), contentScale = ContentScale.Crop)
                when {
                    slot.failed -> Box(
                        Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.5f)).expressiveClickable { onRetry(slot) },
                        contentAlignment = Alignment.Center,
                    ) { Icon(Icons.Rounded.ErrorOutline, "Upload failed, tap to retry", tint = Color.White) }
                    slot.url == null -> Box(Modifier.fillMaxSize().background(Color.Black.copy(alpha = 0.35f)), contentAlignment = Alignment.Center) {
                        LoadingIndicator(Modifier.size(32.dp), color = Color.White)
                    }
                }
                if (index == 0) {
                    Text(
                        "Cover",
                        Modifier.align(Alignment.BottomStart).padding(6.dp).glass().padding(horizontal = 8.dp, vertical = 2.dp),
                        color = Color.White,
                        style = MaterialTheme.typography.labelSmall,
                    )
                }
                IconButton(onClick = { onRemove(slot) }, modifier = Modifier.align(Alignment.TopEnd).size(36.dp)) {
                    Icon(Icons.Rounded.Close, "Remove photo", tint = Color.White, modifier = Modifier.size(18.dp).glass().padding(2.dp))
                }
            }
        }
        if (slots.size < max) {
            item(key = "add") {
                Column(
                    Modifier.animateItem().size(96.dp, 120.dp).clip(Tile)
                        .border(1.5.dp, MaterialTheme.colorScheme.outlineVariant, Tile)
                        .expressiveClickable(onClick = onAdd),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.Center,
                ) {
                    Icon(Icons.Rounded.AddAPhoto, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(if (slots.isEmpty()) "Add photos" else "${slots.size}/$max", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
}

/** Product photo strip (listing page and sheet); tap opens the full-screen viewer at that photo. */
@Composable
fun PhotoGallery(urls: List<String>, thumb: (String) -> String?, full: (String) -> String?) {
    var open by remember { mutableStateOf<Int?>(null) }
    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
        itemsIndexed(urls, key = { i, u -> "$i$u" }) { index, url ->
            AsyncImage(
                thumb(url),
                contentDescription = "Photo ${index + 1} of ${urls.size}",
                contentScale = ContentScale.Crop,
                modifier = Modifier.size(112.dp, 140.dp).clip(Tile).background(MaterialTheme.colorScheme.surfaceContainerHigh)
                    .expressiveClickable { open = index },
            )
        }
    }
    open?.let { start -> PhotoViewer(urls.map { full(it) }, start, onClose = { open = null }, thumbs = urls.map { thumb(it) }) }
}

// ---- full-screen viewer rules (pure, unit-tested) ---------------------------------------------

/** Pull down past 18% of the screen, or flick down fast, to close. */
fun shouldDismiss(dragY: Float, velocityY: Float, height: Float): Boolean =
    dragY > height * 0.18f || (dragY > 0f && velocityY > 1800f)

/** The black backdrop fades as the photo is pulled down (gone at half the screen). */
fun scrimAlpha(dragY: Float, height: Float): Float = (1f - dragY.coerceAtLeast(0f) / (height * 0.5f)).coerceIn(0f, 1f)

/** A zoomed photo can be panned until its edge meets the screen edge, no further. */
fun clampPan(x: Float, y: Float, scale: Float, width: Float, height: Float): Pair<Float, Float> {
    val maxX = (width * (scale - 1f) / 2f).coerceAtLeast(0f)
    val maxY = (height * (scale - 1f) / 2f).coerceAtLeast(0f)
    return x.coerceIn(-maxX, maxX) to y.coerceIn(-maxY, maxY)
}

/** Double-tap: fit to 2.5x; from any other zoom it goes back to fit. */
fun nextZoom(current: Float): Float = if (current < 1.05f) 2.5f else 1f

/**
 * Full-screen photo viewer, opened like a sheet: swipe sideways between photos, pinch or
 * double-tap to zoom (and pan while zoomed), pull down to close with the backdrop fading.
 * A counter on top and a thumbnail strip at the bottom; edge to edge, under the system bars.
 */
@Composable
fun PhotoViewer(urls: List<String?>, start: Int, onClose: () -> Unit, thumbs: List<String?> = urls) {
    Dialog(onDismissRequest = onClose, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val pager = rememberPagerState(initialPage = start) { urls.size }
        val scope = rememberCoroutineScope()
        var zoomed by remember { mutableStateOf(false) }
        val drag = remember { Animatable(0f) }
        var chrome by remember { mutableStateOf(true) }
        val enter = remember { Animatable(0f) }
        LaunchedEffect(Unit) { enter.animateTo(1f, spring(dampingRatio = 0.85f, stiffness = 420f)) }
        BoxWithConstraints(Modifier.fillMaxSize()) {
            val h = constraints.maxHeight.toFloat()
            val close: () -> Unit = {
                scope.launch {
                    drag.animateTo(h, tween(200))
                    onClose()
                }
            }
            Box(Modifier.fillMaxSize().graphicsLayer { alpha = enter.value * scrimAlpha(drag.value, h) }.background(Color.Black))
            HorizontalPager(
                pager,
                Modifier.fillMaxSize().graphicsLayer {
                    translationY = drag.value + (1f - enter.value) * h * 0.12f
                    alpha = enter.value
                    val s = 1f - (drag.value.coerceAtLeast(0f) / h) * 0.25f
                    scaleX = s
                    scaleY = s
                }.pointerInput(zoomed) {
                    if (zoomed) return@pointerInput
                    val tracker = VelocityTracker()
                    detectVerticalDragGestures(
                        onDragEnd = {
                            val v = tracker.calculateVelocity().y
                            tracker.resetTracking()
                            if (shouldDismiss(drag.value, v, h)) close() else scope.launch { drag.animateTo(0f, spring(dampingRatio = 0.7f)) }
                        },
                        onDragCancel = { scope.launch { drag.animateTo(0f) } },
                        onVerticalDrag = { change, dy ->
                            tracker.addPosition(change.uptimeMillis, change.position)
                            scope.launch { drag.snapTo((drag.value + dy).coerceAtLeast(-h * 0.1f)) }
                        },
                    )
                },
                userScrollEnabled = !zoomed,
                key = { it },
            ) { page ->
                ZoomablePhoto(
                    url = urls[page],
                    onZoomChange = { if (page == pager.currentPage) zoomed = it },
                    onTap = { chrome = !chrome },
                )
            }
            val chromeAlpha by animateFloatAsState(if (chrome && drag.value < 40f) 1f else 0f, label = "chrome")
            Row(
                Modifier.fillMaxWidth().graphicsLayer { alpha = chromeAlpha * enter.value }.statusBarsPadding().padding(horizontal = 12.dp, vertical = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                IconButton(onClick = close, modifier = Modifier.size(48.dp).glass()) { Icon(Icons.Rounded.Close, "Close", tint = Color.White) }
                Spacer(Modifier.weight(1f))
                if (urls.size > 1) {
                    Text(
                        "${pager.currentPage + 1} / ${urls.size}",
                        Modifier.glass().padding(horizontal = 14.dp, vertical = 6.dp),
                        color = Color.White,
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
            if (urls.size > 1) {
                LazyRow(
                    Modifier.align(Alignment.BottomCenter).fillMaxWidth().graphicsLayer { alpha = chromeAlpha * enter.value }
                        .navigationBarsPadding().padding(bottom = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(8.dp, Alignment.CenterHorizontally),
                    contentPadding = PaddingValues(horizontal = 16.dp),
                ) {
                    itemsIndexed(thumbs, key = { i, _ -> "t$i" }) { i, url ->
                        val selected = i == pager.currentPage
                        AsyncImage(
                            url,
                            contentDescription = "Photo ${i + 1}",
                            contentScale = ContentScale.Crop,
                            modifier = Modifier.size(48.dp, 60.dp).clip(RoundedCornerShape(10.dp))
                                .border(2.dp, if (selected) Color.White else Color.Transparent, RoundedCornerShape(10.dp))
                                .graphicsLayer { alpha = if (selected) 1f else 0.55f }
                                .clickable { scope.launch { pager.animateScrollToPage(i) } },
                        )
                    }
                }
            }
        }
    }
}

/** One photo that fits the screen, with pinch and double-tap zoom, and pan within its edges. */
@Composable
private fun ZoomablePhoto(url: String?, onZoomChange: (Boolean) -> Unit, onTap: () -> Unit) {
    val scale = remember { Animatable(1f) }
    var pan by remember { mutableStateOf(Offset.Zero) }
    val scope = rememberCoroutineScope()
    BoxWithConstraints(Modifier.fillMaxSize(), contentAlignment = Alignment.Center) {
        val w = constraints.maxWidth.toFloat()
        val h = constraints.maxHeight.toFloat()
        AsyncImage(
            url,
            contentDescription = null,
            contentScale = ContentScale.Fit,
            modifier = Modifier
                .fillMaxSize()
                .pointerInput(Unit) {
                    detectTapGestures(
                        onTap = { onTap() },
                        onDoubleTap = { at ->
                            val target = nextZoom(scale.value)
                            // Zoom towards the tapped point.
                            val toward = if (target > 1f) Offset((w / 2 - at.x) * (target - 1f), (h / 2 - at.y) * (target - 1f)) else Offset.Zero
                            scope.launch { scale.animateTo(target, spring(dampingRatio = 0.8f, stiffness = 400f)) }
                            val (x, y) = clampPan(toward.x, toward.y, target, w, h)
                            pan = Offset(x, y)
                            onZoomChange(target > 1f)
                        },
                    )
                }
                .pointerInput(Unit) {
                    awaitEachGesture {
                        awaitFirstDown(requireUnconsumed = false)
                        do {
                            val event = awaitPointerEvent()
                            val pinching = event.changes.size > 1
                            if (pinching || scale.value > 1.01f) {
                                val next = (scale.value * event.calculateZoom()).coerceIn(1f, 5f)
                                scope.launch { scale.snapTo(next) }
                                val move = event.calculatePan()
                                val (x, y) = clampPan(pan.x + move.x, pan.y + move.y, next, w, h)
                                pan = Offset(x, y)
                                onZoomChange(next > 1.01f)
                                event.changes.forEach { it.consume() }
                            }
                        } while (event.changes.any { it.pressed })
                        if (scale.value < 1.01f) {
                            pan = Offset.Zero
                            onZoomChange(false)
                        }
                    }
                }
                .graphicsLayer {
                    scaleX = scale.value
                    scaleY = scale.value
                    translationX = pan.x
                    translationY = pan.y
                },
        )
    }
}
