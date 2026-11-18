package com.pikzu.core.designsystem

import android.content.Context
import android.graphics.Bitmap
import android.graphics.BitmapFactory
import android.graphics.ImageDecoder
import android.net.Uri
import android.os.Build
import android.provider.OpenableColumns
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.ZoomIn
import androidx.compose.material.icons.rounded.ZoomOut
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Slider
import androidx.compose.material3.SliderDefaults
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Rect
import androidx.compose.ui.geometry.RoundRect
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.FilterQuality
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathFillType
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.IntSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import java.io.ByteArrayOutputStream
import kotlin.math.max
import kotlin.math.min
import kotlin.math.roundToInt
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

// ---- rules (pure, unit-tested) ----------------------------------------------------------------

/** How a photo is framed: [aspect] = width / height; [round] frames avatars and logos as circles. */
data class CropSpec(val aspect: Float, val longEdge: Int, val round: Boolean = false) {
    companion object {
        /** Profile photos and shop logos: square, shown as circles. */
        val Avatar = CropSpec(aspect = 1f, longEdge = 1080, round = true)

        /** Product photos: 4:5 portrait, the same shape as listing tiles and the clip. */
        val Listing = CropSpec(aspect = 4f / 5f, longEdge = 2048)

        /** Chat photos (receipts, proof): the whole photo, no crop step, resized only. */
        val Whole = CropSpec(aspect = 0f, longEdge = 2048)
    }
}

data class FrameSize(val w: Float, val h: Float)

data class CropBox(val left: Int, val top: Int, val width: Int, val height: Int)

/** The fixed crop window inside a [containerW] x [containerH] view: full width, at most 72% tall. */
fun cropFrame(containerW: Float, containerH: Float, aspect: Float, margin: Float): FrameSize {
    var w = containerW - 2 * margin
    var h = w / aspect
    val maxH = containerH * 0.72f
    if (h > maxH) {
        h = maxH
        w = h * aspect
    }
    return FrameSize(w, h)
}

/** Smallest scale at which the image still covers the frame on both axes. */
fun coverScale(imgW: Float, imgH: Float, frameW: Float, frameH: Float): Float = max(frameW / imgW, frameH / imgH)

/** Keeps the image covering the frame: the image centre may move at most the overhang either way. */
fun clampOffset(x: Float, y: Float, scale: Float, imgW: Float, imgH: Float, frameW: Float, frameH: Float): Pair<Float, Float> {
    val maxX = max(0f, (imgW * scale - frameW) / 2)
    val maxY = max(0f, (imgH * scale - frameH) / 2)
    return x.coerceIn(-maxX, maxX) to y.coerceIn(-maxY, maxY)
}

/** The frame, in source-image pixels, for an image centred on the frame plus [offsetX]/[offsetY]. */
fun cropRect(imgW: Float, imgH: Float, frameW: Float, frameH: Float, scale: Float, offsetX: Float, offsetY: Float): CropBox {
    val w = (frameW / scale).roundToInt().coerceAtMost(imgW.toInt())
    val h = (frameH / scale).roundToInt().coerceAtMost(imgH.toInt())
    val left = (imgW / 2 - (frameW / 2 + offsetX) / scale).roundToInt().coerceIn(0, imgW.toInt() - w)
    val top = (imgH / 2 - (frameH / 2 + offsetY) / scale).roundToInt().coerceIn(0, imgH.toInt() - h)
    return CropBox(left, top, w, h)
}

/** Output pixels: the long edge capped at [longEdge], never larger than the crop itself. */
fun cropOutputSize(box: CropBox, longEdge: Int): Pair<Int, Int> {
    val factor = min(1f, longEdge.toFloat() / max(box.width, box.height))
    return (box.width * factor).roundToInt() to (box.height * factor).roundToInt()
}

/** Generous, but bounded: a 108 MP original is ~25 MB; anything bigger is not a phone photo. */
const val MAX_PHOTO_BYTES = 30L * 1024 * 1024
const val MIN_PHOTO_EDGE = 320
private val PHOTO_TYPES = setOf("image/jpeg", "image/png", "image/webp", "image/heic", "image/heif", "image/avif")

/** Why a picked photo can't be used, in words for the user; null when it is fine. */
fun photoProblem(mime: String?, sizeBytes: Long?, width: Int?, height: Int?): String? = when {
    mime != null && mime !in PHOTO_TYPES -> "Use a JPG, PNG, WebP or HEIC photo."
    sizeBytes != null && sizeBytes > MAX_PHOTO_BYTES -> "That photo is over 30 MB. Pick a smaller one."
    width != null && height != null && min(width, height) < MIN_PHOTO_EDGE -> "That photo is too small. Use one at least $MIN_PHOTO_EDGE px wide."
    else -> null
}

// ---- decoding / encoding ------------------------------------------------------------------------

/** Decodes a picked photo upright (EXIF applied) with its long edge at most [maxEdge]. */
private fun decodePhoto(context: Context, uri: Uri, maxEdge: Int = 3000): Bitmap {
    if (Build.VERSION.SDK_INT >= 28) {
        val source = ImageDecoder.createSource(context.contentResolver, uri)
        return ImageDecoder.decodeBitmap(source) { decoder, info, _ ->
            decoder.allocator = ImageDecoder.ALLOCATOR_SOFTWARE
            val long = max(info.size.width, info.size.height)
            if (long > maxEdge) {
                val f = maxEdge.toFloat() / long
                decoder.setTargetSize((info.size.width * f).roundToInt(), (info.size.height * f).roundToInt())
            }
        }
    }
    // ponytail: Android 8 only; no EXIF rotation here (ImageDecoder handles it from Android 9).
    val bounds = BitmapFactory.Options().apply { inJustDecodeBounds = true }
    context.contentResolver.openInputStream(uri)?.use { BitmapFactory.decodeStream(it, null, bounds) }
    var sample = 1
    while (max(bounds.outWidth, bounds.outHeight) / (sample * 2) >= maxEdge) sample *= 2
    return context.contentResolver.openInputStream(uri)?.use {
        BitmapFactory.decodeStream(it, null, BitmapFactory.Options().apply { inSampleSize = sample })
    } ?: error("unreadable")
}

private fun sizeOf(context: Context, uri: Uri): Long? = runCatching {
    context.contentResolver.query(uri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
        if (c.moveToFirst() && !c.isNull(0)) c.getLong(0) else null
    }
}.getOrNull()

private fun cropAndEncode(source: Bitmap, box: CropBox, spec: CropSpec): ByteArray {
    val (w, h) = cropOutputSize(box, spec.longEdge)
    val cut = Bitmap.createBitmap(source, box.left, box.top, box.width, box.height)
    val out = if (cut.width != w || cut.height != h) Bitmap.createScaledBitmap(cut, w, h, true) else cut
    return ByteArrayOutputStream().use { stream ->
        // WebP: about a quarter to a third smaller than JPEG at the same look (Cloudinary keeps it).
        @Suppress("DEPRECATION")
        val webp = if (android.os.Build.VERSION.SDK_INT >= 30) Bitmap.CompressFormat.WEBP_LOSSY else Bitmap.CompressFormat.WEBP
        out.compress(webp, 86, stream)
        stream.toByteArray()
    }
}

// ---- picker + cropper -------------------------------------------------------------------------

/**
 * Photo picker with a fixed-ratio cropper: pick one (or up to [maxItems]); each photo is checked
 * (format, ≤ 30 MB, ≥ 320 px), opened upright, framed by the user and handed over as an
 * upload-ready JPEG. Returns the function that opens the picker.
 */
@Composable
fun rememberPhotoPicker(
    spec: CropSpec,
    maxItems: Int = 1,
    onPhoto: (ByteArray) -> Unit,
    onError: (String) -> Unit,
): () -> Unit {
    val context = LocalContext.current
    val queue = remember { mutableStateListOf<Uri>() }
    var total by remember { mutableIntStateOf(0) }
    var current by remember { mutableStateOf<Bitmap?>(null) }
    val photo by rememberUpdatedState(onPhoto)
    val error by rememberUpdatedState(onError)
    val scope = rememberCoroutineScope()

    fun enqueue(uris: List<Uri>) {
        if (uris.isEmpty()) return
        queue.addAll(uris)
        total = queue.size
    }
    fun next() {
        current = null
        if (queue.isNotEmpty()) queue.removeAt(0)
    }
    val single = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let { u -> enqueue(listOf(u)) } }
    val multi = rememberLauncherForActivityResult(ActivityResultContracts.PickMultipleVisualMedia(max(2, maxItems))) { enqueue(it.take(maxItems)) }

    // Open the next photo in the queue; explain and skip any that can't be used.
    val head = queue.firstOrNull()
    LaunchedEffect(head) {
        if (head == null) return@LaunchedEffect
        val problem = photoProblem(context.contentResolver.getType(head), sizeOf(context, head), null, null)
            ?: runCatching { withContext(Dispatchers.IO) { decodePhoto(context, head) } }.fold(
                onSuccess = { bmp -> photoProblem(null, null, bmp.width, bmp.height).also { if (it == null) current = bmp } },
                onFailure = { "Couldn't open that photo. Try another one." },
            )
        if (problem != null) {
            error(problem)
            next()
        }
    }

    current?.takeIf { spec.aspect == 0f }?.let { bitmap ->
        LaunchedEffect(bitmap) {
            val bytes = withContext(Dispatchers.Default) { cropAndEncode(bitmap, CropBox(0, 0, bitmap.width, bitmap.height), spec) }
            photo(bytes)
            next()
        }
    }
    current?.takeIf { spec.aspect != 0f }?.let { bitmap ->
        val index = total - queue.size + 1
        ImageCropDialog(
            source = bitmap,
            spec = spec,
            title = if (total > 1) "Photo $index of $total" else "Adjust photo",
            onCancel = ::next,
            onCrop = { box ->
                scope.launch {
                    val bytes = withContext(Dispatchers.Default) { cropAndEncode(bitmap, box, spec) }
                    photo(bytes)
                    next()
                }
            },
        )
    }

    return {
        val request = PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly)
        if (maxItems > 1) multi.launch(request) else single.launch(request)
    }
}

/**
 * Full-screen cropper: the frame is fixed (the final shape) and the photo moves under it. Pinch or
 * slide to zoom, drag to position, double-tap to zoom in/out. The photo always covers the frame,
 * so a result never has empty edges.
 */
@Composable
fun ImageCropDialog(source: Bitmap, spec: CropSpec, title: String, onCancel: () -> Unit, onCrop: (CropBox) -> Unit) {
    Dialog(onDismissRequest = onCancel, properties = DialogProperties(usePlatformDefaultWidth = false, decorFitsSystemWindows = false)) {
        val image = remember(source) { source.asImageBitmap() }
        val imgW = source.width.toFloat()
        val imgH = source.height.toFloat()
        var crop by remember(source) { mutableStateOf<CropBox?>(null) }
        Column(Modifier.fillMaxSize().background(Color.Black).statusBarsPadding().navigationBarsPadding()) {
            Row(Modifier.fillMaxWidth().padding(4.dp), verticalAlignment = Alignment.CenterVertically) {
                IconButton(onClick = onCancel) { Icon(Icons.Rounded.Close, "Cancel", tint = Color.White) }
                Text(title, color = Color.White, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
            }
            BoxWithConstraints(Modifier.weight(1f).fillMaxWidth()) {
                val density = LocalDensity.current
                val cw = constraints.maxWidth.toFloat()
                val ch = constraints.maxHeight.toFloat()
                // Leave room under the frame for the zoom slider.
                val frame = cropFrame(cw, ch - with(density) { 72.dp.toPx() }, spec.aspect, with(density) { 20.dp.toPx() })
                val centerY = (ch - with(density) { 72.dp.toPx() }) / 2
                val minScale = coverScale(imgW, imgH, frame.w, frame.h)
                val maxScale = minScale * 5f
                var scale by remember(source, frame) { mutableFloatStateOf(minScale) }
                var ox by remember(source, frame) { mutableFloatStateOf(0f) }
                var oy by remember(source, frame) { mutableFloatStateOf(0f) }
                var touching by remember { mutableStateOf(false) }
                val gridAlpha by animateFloatAsState(if (touching) 0.45f else 0f, label = "grid")
                val zoomAnim = remember { Animatable(0f) }
                val scope = rememberCoroutineScope()
                fun apply(newScale: Float, x: Float, y: Float) {
                    scale = newScale.coerceIn(minScale, maxScale)
                    val (cx, cy) = clampOffset(x, y, scale, imgW, imgH, frame.w, frame.h)
                    ox = cx
                    oy = cy
                }
                LaunchedEffect(scale, ox, oy, frame) { crop = cropRect(imgW, imgH, frame.w, frame.h, scale, ox, oy) }
                Canvas(
                    Modifier
                        .fillMaxSize()
                        .pointerInput(frame) {
                            awaitEachGesture {
                                awaitFirstDown(requireUnconsumed = false)
                                touching = true
                                do {
                                    val event = awaitPointerEvent()
                                } while (event.changes.any { it.pressed })
                                touching = false
                            }
                        }
                        .pointerInput(frame) {
                            detectTransformGestures { centroid, pan, zoom, _ ->
                                val next = (scale * zoom).coerceIn(minScale, maxScale)
                                val f = next / scale
                                // Zoom around the fingers: the point under the centroid stays put.
                                val cx = centroid.x - cw / 2
                                val cy = centroid.y - centerY
                                apply(next, (ox - cx) * f + cx + pan.x, (oy - cy) * f + cy + pan.y)
                            }
                        }
                        .pointerInput(frame) {
                            detectTapGestures(onDoubleTap = {
                                val from = scale
                                val to = if (scale > minScale * 1.4f) minScale else minScale * 2f
                                scope.launch {
                                    zoomAnim.snapTo(0f)
                                    zoomAnim.animateTo(1f) { apply(from + (to - from) * value, ox, oy) }
                                }
                            })
                        },
                ) {
                    val drawW = imgW * scale
                    val drawH = imgH * scale
                    drawImage(
                        image,
                        dstOffset = IntOffset((cw / 2 + ox - drawW / 2).roundToInt(), (centerY + oy - drawH / 2).roundToInt()),
                        dstSize = IntSize(drawW.roundToInt(), drawH.roundToInt()),
                        filterQuality = FilterQuality.Medium,
                    )
                    val fr = Rect(Offset((cw - frame.w) / 2, centerY - frame.h / 2), Size(frame.w, frame.h))
                    val radius = if (spec.round) frame.w / 2 else 18.dp.toPx()
                    val hole = Path().apply {
                        fillType = PathFillType.EvenOdd
                        addRect(Rect(0f, 0f, cw, ch))
                        addRoundRect(RoundRect(fr, CornerRadius(radius)))
                    }
                    drawPath(hole, Color.Black.copy(alpha = 0.62f))
                    drawRoundRect(Color.White, fr.topLeft, fr.size, CornerRadius(radius), style = Stroke(1.5.dp.toPx()))
                    if (gridAlpha > 0f) {
                        for (i in 1..2) {
                            val x = fr.left + fr.width * i / 3
                            val y = fr.top + fr.height * i / 3
                            drawLine(Color.White.copy(alpha = gridAlpha), Offset(x, fr.top), Offset(x, fr.bottom), 1.dp.toPx())
                            drawLine(Color.White.copy(alpha = gridAlpha), Offset(fr.left, y), Offset(fr.right, y), 1.dp.toPx())
                        }
                    }
                }
                Column(Modifier.align(Alignment.BottomCenter).fillMaxWidth().padding(horizontal = 24.dp, vertical = 4.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically) {
                        Icon(Icons.Rounded.ZoomOut, "Zoom out", tint = Color.White.copy(alpha = 0.8f), modifier = Modifier.size(20.dp))
                        Slider(
                            value = ((scale - minScale) / (maxScale - minScale)).coerceIn(0f, 1f),
                            onValueChange = { v -> apply(minScale + v * (maxScale - minScale), ox, oy) },
                            modifier = Modifier.weight(1f).padding(horizontal = 8.dp),
                            colors = SliderDefaults.colors(thumbColor = PikzuTokens.Accent, activeTrackColor = PikzuTokens.Accent),
                        )
                        Icon(Icons.Rounded.ZoomIn, "Zoom in", tint = Color.White.copy(alpha = 0.8f), modifier = Modifier.size(20.dp))
                    }
                    Text(
                        "Pinch or slide to zoom · drag to move",
                        color = Color.White.copy(alpha = 0.7f),
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.align(Alignment.CenterHorizontally),
                    )
                }
            }
            Row(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 12.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                PikzuButton(text = "Cancel", onClick = onCancel, modifier = Modifier.weight(1f), style = PikzuButtonStyle.Tonal)
                PikzuButton(text = "Use photo", onClick = { crop?.let(onCrop) }, modifier = Modifier.weight(1f), enabled = crop != null)
            }
        }
    }
}
