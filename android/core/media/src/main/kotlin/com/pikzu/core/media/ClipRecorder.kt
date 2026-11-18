package com.pikzu.core.media

import androidx.compose.runtime.snapshotFlow
import android.Manifest
import android.annotation.SuppressLint
import android.content.pm.PackageManager
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.camera.compose.CameraXViewfinder
import androidx.camera.core.Camera
import androidx.camera.core.CameraSelector
import androidx.camera.core.FocusMeteringAction
import androidx.camera.core.Preview
import androidx.camera.core.SurfaceOrientedMeteringPointFactory
import androidx.camera.core.SurfaceRequest
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.lifecycle.awaitInstance
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.camera.viewfinder.compose.MutableCoordinateTransformer
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.FlashOff
import androidx.compose.material.icons.rounded.FlashOn
import androidx.compose.material.icons.rounded.FlipCameraAndroid
import androidx.compose.material.icons.rounded.Grid3x3
import androidx.compose.material.icons.rounded.GridOff
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material.icons.rounded.LockOpen
import androidx.compose.material.icons.rounded.Pause
import androidx.compose.material.icons.rounded.PlayArrow
import androidx.compose.material.icons.rounded.Timer
import androidx.compose.material.icons.rounded.Timer10
import androidx.compose.material.icons.rounded.Timer3
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.core.content.ContextCompat
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuTokens
import com.pikzu.core.designsystem.PrimaryButton
import com.pikzu.core.designsystem.ScreenColumn
import java.io.File
import java.util.Locale
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin
import kotlinx.coroutines.awaitCancellation
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

private val PERMISSIONS = arrayOf(Manifest.permission.CAMERA, Manifest.permission.RECORD_AUDIO)

// ---- rules (pure, unit-tested) ----------------------------------------------------------------

enum class PressOutcome { TapToggle, StopOnRelease, Locked }

/**
 * Snapchat-style shutter: a quick tap toggles hands-free recording, a hold records until release,
 * and sliding [LOCK_DP] to the left locks the recording so the finger can let go.
 */
fun pressOutcome(heldMs: Long, dragXPx: Float, wasRecording: Boolean, density: Float): PressOutcome = when {
    !wasRecording && dragXPx <= -LOCK_DP * density -> PressOutcome.Locked
    heldMs < TAP_MS -> PressOutcome.TapToggle
    else -> PressOutcome.StopOnRelease
}

/** TikTok-style: while holding, sliding up zooms in (half the screen = full zoom), down zooms out. */
fun zoomFromDrag(startLinear: Float, dragUpPx: Float, screenHeightPx: Float): Float =
    (startLinear + dragUpPx / (screenHeightPx * 0.5f)).coerceIn(0f, 1f)

/** Highest zoom used: just below the ~3x telephoto switch, so colour and exposure never jump. */
fun zoomCap(maxRatio: Float): Float = minOf(maxRatio, 2.8f)

/** Slide-up zoom in ratio terms between 1x and [cap]. */
fun zoomRatioFromDrag(startRatio: Float, dragUpPx: Float, screenHeightPx: Float, cap: Float): Float {
    val span = (cap - 1f).coerceAtLeast(0.0001f)
    return 1f + span * zoomFromDrag((startRatio - 1f) / span, dragUpPx, screenHeightPx)
}

/** Countdown before recording: off → 3 s → 10 s → off. */
fun nextTimer(current: Int): Int = when (current) {
    0 -> 3
    3 -> 10
    else -> 0
}

fun recordClock(ms: Long): String {
    val s = (ms / 1_000).coerceAtLeast(0)
    return String.format(Locale.ROOT, "%d:%02d", s / 60, s % 60)
}

/** The prompt to show at [elapsedMs]: prompts are spread evenly across the clip; before recording, the first. */
fun promptAt(prompts: List<String>, elapsedMs: Long, maxSec: Int): String? {
    if (prompts.isEmpty()) return null
    val slotMs = (maxSec * 1_000L / prompts.size).coerceAtLeast(1)
    return prompts[(elapsedMs / slotMs).toInt().coerceIn(0, prompts.lastIndex)]
}

private const val TAP_MS = 250L
private const val LOCK_DP = 72f

// ---- UI ----------------------------------------------------------------------------------------

/**
 * Proof-video camera with the controls people know from TikTok and Snapchat: tap to record
 * hands-free or hold to record; slide left to lock; slide up (while holding) or pinch to zoom;
 * 1×/2×/3× presets; tap to focus; double-tap to flip; flash, 3/10 s timer, grid; pause/resume;
 * then a review screen to retake or use the video. The proof code and the prompts stay on screen.
 */
@Composable
fun ClipRecorder(
    proofCode: String,
    prompts: List<String>,
    minSec: Int,
    maxSec: Int,
    onRecorded: (File) -> Unit,
    modifier: Modifier = Modifier,
    onCancel: () -> Unit = {},
) {
    val context = LocalContext.current
    var granted by remember {
        mutableStateOf(PERMISSIONS.all { ContextCompat.checkSelfPermission(context, it) == PackageManager.PERMISSION_GRANTED })
    }
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.RequestMultiplePermissions()) { result ->
        granted = result.values.all { it }
    }
    LaunchedEffect(Unit) { if (!granted) launcher.launch(PERMISSIONS) }
    var review by remember { mutableStateOf<File?>(null) }
    BackHandler {
        val r = review
        if (r != null) {
            r.delete()
            review = null
        } else {
            onCancel()
        }
    }
    val reviewing = review
    when {
        !granted -> ScreenColumn(modifier.statusBarsPadding()) {
            Text("Record your video", style = MaterialTheme.typography.titleLarge)
            Text("Pikzu needs the camera and microphone to record a short video of your item. Videos are only used for your listing.")
            PrimaryButton("Allow camera and microphone", onClick = { launcher.launch(PERMISSIONS) })
        }
        reviewing != null -> ClipReview(
            file = reviewing,
            onRetake = {
                reviewing.delete()
                review = null
            },
            onUse = { onRecorded(reviewing) },
            modifier = modifier,
        )
        else -> CameraScreen(proofCode, prompts, minSec, maxSec, onCancel, onDone = { review = it }, modifier)
    }
}

@SuppressLint("MissingPermission") // Shown only once CAMERA and RECORD_AUDIO are granted.
@Composable
private fun CameraScreen(
    proofCode: String,
    prompts: List<String>,
    minSec: Int,
    maxSec: Int,
    onCancel: () -> Unit,
    onDone: (File) -> Unit,
    modifier: Modifier,
) {
    val context = LocalContext.current
    val lifecycleOwner = LocalLifecycleOwner.current
    val haptics = LocalHapticFeedback.current
    val density = LocalDensity.current.density
    val scope = rememberCoroutineScope()

    var surfaceRequest by remember { mutableStateOf<SurfaceRequest?>(null) }
    var camera by remember { mutableStateOf<Camera?>(null) }
    var back by remember { mutableStateOf(true) }
    var torch by remember { mutableStateOf(false) }
    var grid by remember { mutableStateOf(false) }
    var timer by remember { mutableIntStateOf(0) }
    var countdown by remember { mutableIntStateOf(0) }
    var recording by remember { mutableStateOf<Recording?>(null) }
    var paused by remember { mutableStateOf(false) }
    var locked by remember { mutableStateOf(false) }
    var holding by remember { mutableStateOf(false) }
    var dragX by remember { mutableFloatStateOf(0f) }
    var elapsedMs by remember { mutableLongStateOf(0L) }
    var message by remember { mutableStateOf<String?>(null) }
    var zoomLabel by remember { mutableStateOf<String?>(null) }
    // One animated zoom value drives the camera every frame: pinch, slide and presets all glide.
    val zoom = remember { Animatable(1f) }
    LaunchedEffect(camera) {
        zoom.snapTo(1f)
        snapshotFlow { zoom.value }.collect { camera?.cameraControl?.setZoomRatio(it) }
    }
    fun cap() = zoomCap(camera?.cameraInfo?.zoomState?.value?.maxZoomRatio ?: 1f)
    var focusAt by remember { mutableStateOf<Offset?>(null) }
    val focusRing = remember { Animatable(1f) }
    val transformer = remember { MutableCoordinateTransformer() }
    val videoCapture = remember {
        val quality = QualitySelector.from(Quality.FHD, FallbackStrategy.lowerQualityOrHigherThan(Quality.HD))
        VideoCapture.withOutput(Recorder.Builder().setQualitySelector(quality).build())
    }

    LaunchedEffect(lifecycleOwner, back) {
        val provider = ProcessCameraProvider.awaitInstance(context)
        val preview = Preview.Builder().build().apply { setSurfaceProvider { surfaceRequest = it } }
        provider.unbindAll()
        val selector = if (back) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
        camera = provider.bindToLifecycle(lifecycleOwner, selector, preview, videoCapture)
        torch = false
        try {
            awaitCancellation()
        } finally {
            provider.unbindAll()
        }
    }
    DisposableEffect(Unit) { onDispose { recording?.stop() } }
    LaunchedEffect(message) {
        if (message != null) {
            delay(3_200)
            message = null
        }
    }
    LaunchedEffect(zoomLabel) {
        if (zoomLabel != null) {
            delay(900)
            zoomLabel = null
        }
    }

    fun showZoom() {
        zoomLabel = String.format(Locale.ROOT, "%.1f×", zoom.value)
    }

    fun startRecording() {
        message = null
        elapsedMs = 0
        paused = false
        val file = File(context.cacheDir, "clips/clip-${System.currentTimeMillis()}.mp4").apply { parentFile?.mkdirs() }
        val output = FileOutputOptions.Builder(file).setDurationLimitMillis(maxSec * 1_000L).build()
        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
        recording = videoCapture.output.prepareRecording(context, output)
            .withAudioEnabled()
            .start(ContextCompat.getMainExecutor(context)) { event ->
                when (event) {
                    is VideoRecordEvent.Status -> elapsedMs = event.recordingStats.recordedDurationNanos / 1_000_000
                    is VideoRecordEvent.Finalize -> {
                        recording = null
                        locked = false
                        paused = false
                        val ok = !event.hasError() || event.error == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED
                        when {
                            !ok -> message = "Recording failed. Please try again."
                            elapsedMs < minSec * 1_000L -> message = "Record at least $minSec seconds. Tap to record hands-free, or hold and slide left to lock."
                            else -> onDone(file)
                        }
                        if (message != null) file.delete()
                    }
                    else -> Unit
                }
            }
    }

    fun stopRecording() {
        haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
        recording?.stop()
    }

    fun beginWithTimer() {
        scope.launch {
            for (n in timer downTo 1) {
                countdown = n
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                delay(1_000)
            }
            countdown = 0
            startRecording()
        }
    }

    val isRecording = recording != null
    BoxWithConstraints(modifier.fillMaxSize().background(Color.Black)) {
        val screenH = constraints.maxHeight.toFloat()
        surfaceRequest?.let { request ->
            CameraXViewfinder(
                surfaceRequest = request,
                coordinateTransformer = transformer,
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(camera) {
                        detectTransformGestures { _, _, pinch, _ ->
                            scope.launch { zoom.snapTo((zoom.value * pinch).coerceIn(1f, cap())) }
                            showZoom()
                        }
                    }
                    .pointerInput(camera, isRecording) {
                        detectTapGestures(
                            onTap = { tap ->
                                val point = with(transformer) { tap.transform() }
                                val factory = SurfaceOrientedMeteringPointFactory(request.resolution.width.toFloat(), request.resolution.height.toFloat())
                                camera?.cameraControl?.startFocusAndMetering(FocusMeteringAction.Builder(factory.createPoint(point.x, point.y)).build())
                                focusAt = tap
                                scope.launch {
                                    focusRing.snapTo(1.4f)
                                    focusRing.animateTo(1f, spring(dampingRatio = 0.5f, stiffness = 500f))
                                    delay(900)
                                    focusAt = null
                                }
                            },
                            onDoubleTap = { if (!isRecording) back = !back },
                        )
                    },
            )
        }
        if (grid) GridLines()
        focusAt?.let { at ->
            val ring = 72.dp
            Box(
                Modifier
                    .offset { IntOffset((at.x - ring.toPx() / 2).roundToInt(), (at.y - ring.toPx() / 2).roundToInt()) }
                    .size(ring * focusRing.value)
                    .border(2.dp, PikzuTokens.Accent, CircleShape),
            )
        }

        // Top bar: close and quick settings (hidden while recording, like TikTok).
        AnimatedVisibility(!isRecording, Modifier.align(Alignment.TopCenter), enter = fadeIn(), exit = fadeOut()) {
            Row(
                Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 8.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                TopIcon(Icons.Rounded.Close, "Close camera", onClick = onCancel)
                Spacer(Modifier.weight(1f))
                if (back) {
                    TopIcon(if (torch) Icons.Rounded.FlashOn else Icons.Rounded.FlashOff, if (torch) "Flash off" else "Flash on", highlighted = torch) {
                        torch = !torch
                        camera?.cameraControl?.enableTorch(torch)
                    }
                }
                TopIcon(
                    when (timer) {
                        3 -> Icons.Rounded.Timer3
                        10 -> Icons.Rounded.Timer10
                        else -> Icons.Rounded.Timer
                    },
                    "Timer: ${if (timer == 0) "off" else "$timer seconds"}",
                    highlighted = timer > 0,
                ) { timer = nextTimer(timer) }
                TopIcon(if (grid) Icons.Rounded.Grid3x3 else Icons.Rounded.GridOff, if (grid) "Hide grid" else "Show grid", highlighted = grid) { grid = !grid }
                TopIcon(Icons.Rounded.FlipCameraAndroid, "Flip camera") { back = !back }
            }
        }

        // Proof code, always visible and big enough to read on the video; the clock while recording.
        Column(
            Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 60.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            if (isRecording) {
                Row(
                    Modifier.clip(CircleShape).background(Color.Black.copy(alpha = 0.55f)).padding(horizontal = 12.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Box(Modifier.size(8.dp).clip(CircleShape).background(if (paused) Color.White else PikzuTokens.Danger))
                    Text(
                        "${recordClock(elapsedMs)} / ${recordClock(maxSec * 1_000L)}${if (paused) " · paused" else ""}",
                        color = Color.White,
                        style = MaterialTheme.typography.labelLarge,
                    )
                }
            }
        }

        zoomLabel?.let {
            Text(
                it,
                Modifier.align(Alignment.Center).clip(CircleShape).background(Color.Black.copy(alpha = 0.5f)).padding(horizontal = 14.dp, vertical = 6.dp),
                color = Color.White,
                style = MaterialTheme.typography.titleMedium,
            )
        }
        AnimatedContent(countdown, Modifier.align(Alignment.Center), transitionSpec = { (scaleIn() + fadeIn()) togetherWith (scaleOut() + fadeOut()) }, label = "countdown") { n ->
            if (n > 0) Text("$n", color = Color.White, fontSize = 120.sp, fontWeight = FontWeight.Black)
        }

        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(bottom = 20.dp),
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            promptAt(prompts, elapsedMs, maxSec)?.let { prompt ->
                // First line English, second (if any) Nepali, a little smaller.
                val lines = prompt.lines()
                Column(
                    Modifier.padding(horizontal = 24.dp).clip(RoundedCornerShape(16.dp)).background(Color.Black.copy(alpha = 0.55f)).padding(horizontal = 14.dp, vertical = 10.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                ) {
                    Text(lines.first(), color = Color.White, style = MaterialTheme.typography.titleSmall)
                    lines.getOrNull(1)?.let { Text(it, color = Color.White.copy(alpha = 0.85f), style = MaterialTheme.typography.bodyMedium) }
                }
            }
            message?.let {
                Text(
                    it,
                    Modifier.padding(horizontal = 24.dp).clip(RoundedCornerShape(12.dp)).background(PikzuTokens.Danger.copy(alpha = 0.92f)).padding(horizontal = 12.dp, vertical = 8.dp),
                    color = Color.White,
                    style = MaterialTheme.typography.bodyMedium,
                )
            }
            if (!isRecording && back) {
                ZoomPresets { ratio ->
                    scope.launch { zoom.animateTo(ratio.coerceIn(1f, cap()), spring(dampingRatio = 1f, stiffness = 260f)) }
                    zoomLabel = String.format(Locale.ROOT, "%.1f×", ratio)
                }
            }

            Box(Modifier.fillMaxWidth().height(110.dp), contentAlignment = Alignment.Center) {
                val side = (-104).dp
                // While holding: the lock target. Once hands-free: pause / resume.
                Pop(holding && !locked, Modifier.offset(x = side)) {
                    val near = dragX <= -LOCK_DP * density * 0.6f
                    Box(
                        Modifier.size(52.dp).clip(CircleShape).background(if (near) PikzuTokens.Accent else Color.White.copy(alpha = 0.22f)),
                        contentAlignment = Alignment.Center,
                    ) { Icon(if (near) Icons.Rounded.Lock else Icons.Rounded.LockOpen, "Slide here to lock", tint = if (near) PikzuTokens.Ink else Color.White) }
                }
                Pop(isRecording && !holding, Modifier.offset(x = side)) {
                    IconButton(
                        onClick = {
                            val r = recording
                            if (r != null) {
                                if (paused) r.resume() else r.pause()
                                paused = !paused
                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                            }
                        },
                        modifier = Modifier.size(52.dp).clip(CircleShape).background(Color.White.copy(alpha = 0.22f)),
                    ) { Icon(if (paused) Icons.Rounded.PlayArrow else Icons.Rounded.Pause, if (paused) "Resume" else "Pause", tint = Color.White) }
                }
                if (locked) Icon(Icons.Rounded.Lock, "Recording locked", tint = PikzuTokens.Accent, modifier = Modifier.offset(x = 92.dp).size(22.dp))

                RecordButton(
                    recording = isRecording,
                    progress = (elapsedMs / (maxSec * 1_000f)).coerceIn(0f, 1f),
                    minFraction = minSec / maxSec.toFloat(),
                    dragX = if (holding && !locked) dragX.coerceAtMost(0f) else 0f,
                    modifier = Modifier.pointerInput(camera, timer) {
                        awaitEachGesture {
                            val down = awaitFirstDown()
                            if (countdown > 0) return@awaitEachGesture
                            val wasRecording = recording != null
                            val startedAt = System.currentTimeMillis()
                            val startZoom = zoom.value
                            val holdToRecord = !wasRecording && timer == 0
                            if (holdToRecord) startRecording()
                            holding = holdToRecord
                            dragX = 0f
                            var lockedNow = false
                            while (true) {
                                val event = awaitPointerEvent()
                                val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                if (!change.pressed) break
                                val delta = change.position - down.position
                                dragX = delta.x
                                if (holding && !lockedNow && pressOutcome(0, delta.x, false, density) == PressOutcome.Locked) {
                                    lockedNow = true
                                    locked = true
                                    holding = false
                                    haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                }
                                if (holding && abs(delta.y) > 24.dp.toPx()) {
                                    val target = zoomRatioFromDrag(startZoom, -delta.y, screenH, cap())
                                    scope.launch { zoom.snapTo(target) }
                                    showZoom()
                                }
                                change.consume()
                            }
                            holding = false
                            dragX = 0f
                            if (lockedNow) return@awaitEachGesture
                            when (pressOutcome(System.currentTimeMillis() - startedAt, 0f, wasRecording, density)) {
                                PressOutcome.TapToggle -> when {
                                    wasRecording -> stopRecording()
                                    timer > 0 -> beginWithTimer()
                                    else -> Unit // hands-free: keeps recording until the next tap
                                }
                                PressOutcome.StopOnRelease -> if (holdToRecord) stopRecording()
                                PressOutcome.Locked -> Unit
                            }
                        }
                    },
                )
            }
            Text(
                when {
                    countdown > 0 -> "Starting in $countdown…"
                    locked -> "Locked · tap the button to finish"
                    holding -> "Slide ← to lock · slide ↑ to zoom"
                    isRecording -> "Tap to finish · at least $minSec s"
                    timer > 0 -> "Tap to start a ${timer}s countdown"
                    else -> "Tap or hold to record · $minSec–$maxSec s"
                },
                color = Color.White.copy(alpha = 0.85f),
                style = MaterialTheme.typography.labelMedium,
            )
        }
    }
}

@Composable
private fun TopIcon(icon: ImageVector, description: String, highlighted: Boolean = false, onClick: () -> Unit) {
    IconButton(onClick = onClick, modifier = Modifier.size(44.dp)) {
        Icon(icon, contentDescription = description, tint = if (highlighted) PikzuTokens.Accent else Color.White)
    }
}

@Composable
private fun ZoomPresets(onPick: (Float) -> Unit) {
    Row(
        Modifier.clip(CircleShape).background(Color.Black.copy(alpha = 0.4f)).padding(4.dp),
        horizontalArrangement = Arrangement.spacedBy(4.dp),
    ) {
        listOf(1f to "1×", 2f to "2×").forEach { (ratio, label) ->
            Text(
                label,
                Modifier.clip(CircleShape).pointerInput(Unit) { detectTapGestures { onPick(ratio) } }
                    .background(Color.White.copy(alpha = 0.16f)).padding(horizontal = 12.dp, vertical = 6.dp),
                color = Color.White,
                style = MaterialTheme.typography.labelLarge,
            )
        }
    }
}

/** Shutter: a ring that fills with time (a tick marks the minimum); the red core shrinks to a stop square. */
@Composable
private fun RecordButton(recording: Boolean, progress: Float, minFraction: Float, dragX: Float, modifier: Modifier = Modifier) {
    val inner by animateDpAsState(if (recording) 34.dp else 64.dp, spring(dampingRatio = 0.6f, stiffness = 500f), label = "inner")
    val corner by animateDpAsState(if (recording) 10.dp else 32.dp, label = "corner")
    val outer by animateFloatAsState(if (recording) 1.12f else 1f, tween(200), label = "outer")
    Box(
        modifier
            .offset { IntOffset(dragX.roundToInt(), 0) }
            .size(96.dp)
            .semantics { contentDescription = if (recording) "Stop recording" else "Record" },
        contentAlignment = Alignment.Center,
    ) {
        Canvas(Modifier.size(84.dp * outer)) {
            val stroke = 6.dp.toPx()
            val r = size.minDimension / 2 - stroke / 2
            drawCircle(Color.White.copy(alpha = 0.4f), radius = r, style = Stroke(stroke))
            if (recording) {
                drawArc(PikzuTokens.Danger, -90f, 360f * progress, false, style = Stroke(stroke, cap = StrokeCap.Round))
                val angle = Math.toRadians((-90f + 360f * minFraction).toDouble())
                drawLine(
                    Color.White,
                    Offset(center.x + (r - stroke) * cos(angle).toFloat(), center.y + (r - stroke) * sin(angle).toFloat()),
                    Offset(center.x + (r + stroke) * cos(angle).toFloat(), center.y + (r + stroke) * sin(angle).toFloat()),
                    strokeWidth = 2.dp.toPx(),
                )
            }
        }
        Box(Modifier.size(inner).clip(RoundedCornerShape(corner)).background(PikzuTokens.Danger))
    }
}

@Composable
private fun GridLines() {
    Canvas(Modifier.fillMaxSize()) {
        val c = Color.White.copy(alpha = 0.35f)
        for (i in 1..2) {
            drawLine(c, Offset(size.width * i / 3, 0f), Offset(size.width * i / 3, size.height), 1.dp.toPx())
            drawLine(c, Offset(0f, size.height * i / 3), Offset(size.width, size.height * i / 3), 1.dp.toPx())
        }
    }
}

/** The recorded video on loop, with Retake / Use video. */
@Composable
private fun ClipReview(file: File, onRetake: () -> Unit, onUse: () -> Unit, modifier: Modifier) {
    Box(modifier.fillMaxSize().background(Color.Black)) {
        ClipPreview(file, Modifier.fillMaxSize())
        Text(
            "Check that the item is clear and well lit.",
            Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(16.dp).clip(RoundedCornerShape(12.dp))
                .background(Color.Black.copy(alpha = 0.55f)).padding(horizontal = 12.dp, vertical = 8.dp),
            color = Color.White,
            style = MaterialTheme.typography.bodyMedium,
        )
        Row(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(20.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            PikzuButton("Retake", onRetake, modifier = Modifier.weight(1f), style = PikzuButtonStyle.Tonal)
            PikzuButton("Use video", onUse, modifier = Modifier.weight(1f))
        }
    }
}

/** Pop-in side control (outside any Row/Column scope, so the plain AnimatedVisibility applies). */
@Composable
private fun Pop(visible: Boolean, modifier: Modifier, content: @Composable () -> Unit) {
    AnimatedVisibility(visible, modifier, enter = fadeIn() + scaleIn(), exit = fadeOut() + scaleOut()) { content() }
}

