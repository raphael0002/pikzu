package com.pikzu.core.maps

import org.maplibre.android.style.sources.GeoJsonOptions
import android.graphics.Typeface
import android.graphics.Rect
import android.graphics.Path
import android.graphics.Paint
import android.graphics.Canvas
import android.graphics.Bitmap
import android.annotation.SuppressLint
import android.content.Context
import android.graphics.RectF
import android.location.LocationManager
import android.os.Build
import android.os.CancellationSignal
import android.os.Handler
import android.os.Looper
import java.util.concurrent.atomic.AtomicBoolean
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import androidx.lifecycle.compose.LocalLifecycleOwner
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuTokens
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapLibreMapOptions
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.expressions.Expression
import org.maplibre.android.style.layers.CircleLayer
import org.maplibre.android.style.layers.FillLayer
import org.maplibre.android.style.layers.LineLayer
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point
import org.maplibre.geojson.Polygon

/** A point on the map (WGS84). */
data class GeoPoint(val lat: Double, val lng: Double)

/** A labelled pin, e.g. a listing with its price. */
data class MapPin(val id: String, val point: GeoPoint, val label: String)

/** The visible map area. */
data class GeoBounds(val south: Double, val west: Double, val north: Double, val east: Double)

/** Kathmandu Durbar Square: the default view before we know where the user is. */
val Kathmandu = GeoPoint(27.7046, 85.3074)

/** Nepal's bounding box (the API only accepts points inside it). */
fun inNepal(p: GeoPoint): Boolean = p.lat in 26.3..30.5 && p.lng in 80.0..88.3

// OpenFreeMap: OpenStreetMap vector tiles, free for commercial use, no key. Attribution stays on.
// Liberty: Google-like colours (green parks, blue water, warm roads); Fiord: a calm blue night map.
// OpenFreeMap "fiord" in both themes: calm, dark blue-grey, price pins stand out.
private const val LIGHT_STYLE = "https://tiles.openfreemap.org/styles/fiord"
private const val DARK_STYLE = "https://tiles.openfreemap.org/styles/fiord"

/** Minor points of interest (cafés, shops, ATMs…) clutter a map whose job is showing listings. */
private val CLUTTER_LAYERS = setOf("poi_r20", "poi_r7")

/** Google's location blue: the user's dot and the pickup circle read as "places", not as brand. */
private const val LOCATION_BLUE = 0xFF1A73E8.toInt()

/**
 * Radius that surely contains the seller's real spot: the API rounds coordinates to 0.01°, so the
 * truth is up to half a step away on each axis (≈ 745 m in Kathmandu). Rounded up to 50 m.
 */
fun pickupRadiusM(lat: Double): Double {
    val dLat = 0.005 * 111_320.0
    val dLng = 0.005 * 111_320.0 * cos(lat * PI / 180)
    return kotlin.math.ceil(kotlin.math.hypot(dLat, dLng) / 50.0) * 50.0
}

/** Zoom at which a circle of [radiusM] fills ~77% of a [widthDp]-wide map (512 px tiles). */
fun zoomToFit(radiusM: Double, lat: Double, widthDp: Float): Double =
    kotlin.math.log2(78_271.517 * cos(lat * PI / 180) * widthDp * 0.77 / (2 * radiusM))

/** Ring of [steps] points [radiusM] around [center], for the approximate-area circle. */
fun circlePolygon(center: GeoPoint, radiusM: Double, steps: Int = 48): List<GeoPoint> {
    val dLat = radiusM / 111_320.0
    val dLng = radiusM / (111_320.0 * cos(center.lat * PI / 180))
    return (0..steps).map { i ->
        val a = 2 * PI * i / steps
        GeoPoint(center.lat + dLat * sin(a), center.lng + dLng * cos(a))
    }
}

/**
 * MapLibre map for Compose. Price pins (Marigold dots with labels), an optional approximate area
 * circle and the user's own position. Texture mode, so it clips to rounded cards and joins
 * screen transitions. Non-[interactive] maps are static previews (no gestures).
 */
@Composable
fun PikzuMap(
    center: GeoPoint,
    zoom: Double,
    modifier: Modifier = Modifier,
    pins: List<MapPin> = emptyList(),
    selectedPin: String? = null,
    area: GeoPoint? = null,
    areaRadiusM: Double = 900.0,
    me: GeoPoint? = null,
    interactive: Boolean = true,
    onPinClick: (String) -> Unit = {},
    /** Group nearby pins into numbered bubbles; tapping one zooms in. */
    cluster: Boolean = false,
    /** Called when the camera settles, with what's on screen (load items for this area). */
    onCameraIdle: ((GeoBounds, Double) -> Unit)? = null,
) {
    val context = LocalContext.current
    val dark = Pikzu.colors.isDark
    val mapView = remember {
        MapLibre.getInstance(context.applicationContext)
        MapView(context, MapLibreMapOptions.createFromAttributes(context).textureMode(true)).apply { onCreate(null) }
    }
    val lifecycle = LocalLifecycleOwner.current.lifecycle
    DisposableEffect(lifecycle, mapView) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView.onStart()
                Lifecycle.Event.ON_RESUME -> mapView.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView.onPause()
                Lifecycle.Event.ON_STOP -> mapView.onStop()
                else -> Unit
            }
        }
        lifecycle.addObserver(observer)
        onDispose {
            lifecycle.removeObserver(observer)
            mapView.onPause()
            mapView.onStop()
            mapView.onDestroy()
        }
    }

    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    var style by remember { mutableStateOf<Style?>(null) }
    val pinClick by rememberUpdatedState(onPinClick)
    val cameraIdle by rememberUpdatedState(onCameraIdle)

    LaunchedEffect(mapView, dark) {
        style = null
        mapView.getMapAsync { m ->
            m.uiSettings.apply {
                isLogoEnabled = false
                isCompassEnabled = false
                isRotateGesturesEnabled = false
                isTiltGesturesEnabled = false
                setAllGesturesEnabled(interactive)
            }
            if (map == null) {
                m.cameraPosition = CameraPosition.Builder().target(LatLng(center.lat, center.lng)).zoom(zoom).build()
                m.addOnMapClickListener { latLng ->
                    val p = m.projection.toScreenLocation(latLng)
                    val r = 28f * context.resources.displayMetrics.density
                    val box = RectF(p.x - r, p.y - r, p.x + r, p.y + r)
                    // A cluster: zoom in two steps on it so its pins separate.
                    val group = m.queryRenderedFeatures(box, CLUSTERS).firstOrNull()
                    if (group != null) {
                        val at = group.geometry() as? Point
                        if (at != null) {
                            m.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(at.latitude(), at.longitude()), m.cameraPosition.zoom + 2), 400)
                        }
                        return@addOnMapClickListener true
                    }
                    val hit = m.queryRenderedFeatures(box, PIN_LABELS).firstOrNull()?.getStringProperty("id")
                    if (hit != null) pinClick(hit)
                    hit != null
                }
                m.addOnCameraIdleListener {
                    val b = m.projection.visibleRegion.latLngBounds
                    cameraIdle?.invoke(GeoBounds(b.latitudeSouth, b.longitudeWest, b.latitudeNorth, b.longitudeEast), m.cameraPosition.zoom)
                }
            }
            m.setStyle(Style.Builder().fromUri(if (dark) DARK_STYLE else LIGHT_STYLE)) { s ->
                CLUTTER_LAYERS.forEach { id -> s.getLayer(id)?.setProperties(PropertyFactory.visibility("none")) }
                addPikzuLayers(s, dark, cluster)
                style = s
            }
            map = m
        }
    }

    // Data: re-applied whenever pins, selection, area or "me" change (and after a style reload).
    LaunchedEffect(style, pins, selectedPin, area, me) {
        val s = style ?: return@LaunchedEffect
        val density = context.resources.displayMetrics.density
        pins.forEach { pin ->
            val sel = pin.id == selectedPin
            val icon = bubbleId(pin.label, sel)
            if (s.getImage(icon) == null) s.addImage(icon, priceBubble(pin.label, sel, dark, density))
        }
        s.getSourceAs<GeoJsonSource>(PINS)?.setGeoJson(
            FeatureCollection.fromFeatures(
                pins.map { pin ->
                    Feature.fromGeometry(Point.fromLngLat(pin.point.lng, pin.point.lat)).apply {
                        addStringProperty("id", pin.id)
                        addStringProperty("label", pin.label)
                        addStringProperty("icon", bubbleId(pin.label, pin.id == selectedPin))
                        addBooleanProperty("selected", pin.id == selectedPin)
                    }
                },
            ),
        )
        s.getSourceAs<GeoJsonSource>(AREA)?.setGeoJson(
            FeatureCollection.fromFeatures(
                listOfNotNull(
                    area?.let { c ->
                        Feature.fromGeometry(Polygon.fromLngLats(listOf(circlePolygon(c, areaRadiusM).map { Point.fromLngLat(it.lng, it.lat) })))
                    },
                ),
            ),
        )
        s.getSourceAs<GeoJsonSource>(ME)?.setGeoJson(
            FeatureCollection.fromFeatures(listOfNotNull(me?.let { Feature.fromGeometry(Point.fromLngLat(it.lng, it.lat)) })),
        )
    }

    // Camera follows the caller's centre with a short, eased flight.
    LaunchedEffect(map, center, zoom) {
        map?.animateCamera(CameraUpdateFactory.newLatLngZoom(LatLng(center.lat, center.lng), zoom), 450)
    }

    AndroidView(factory = { mapView }, modifier = modifier)
}

private const val PINS = "pikzu-pins"
private const val AREA = "pikzu-area"
private const val ME = "pikzu-me"
private const val PIN_LABELS = "pikzu-pin-labels"
private const val CLUSTERS = "pikzu-clusters"

private fun addPikzuLayers(style: Style, dark: Boolean, cluster: Boolean) {
    val paper = android.graphics.Color.WHITE
    style.addSource(GeoJsonSource(AREA))
    style.addSource(GeoJsonSource(ME))
    style.addSource(
        GeoJsonSource(PINS, GeoJsonOptions().withCluster(cluster).withClusterRadius(46).withClusterMaxZoom(15)),
    )
    style.addLayer(FillLayer("$AREA-fill", AREA).withProperties(PropertyFactory.fillColor(LOCATION_BLUE), PropertyFactory.fillOpacity(if (dark) 0.22f else 0.14f)))
    style.addLayer(LineLayer("$AREA-line", AREA).withProperties(PropertyFactory.lineColor(LOCATION_BLUE), PropertyFactory.lineWidth(2f), PropertyFactory.lineOpacity(0.9f)))
    // "You are here": soft halo + white-ringed blue dot.
    style.addLayer(
        CircleLayer("$ME-halo", ME).withProperties(
            PropertyFactory.circleRadius(18f),
            PropertyFactory.circleColor(LOCATION_BLUE),
            PropertyFactory.circleOpacity(0.18f),
        ),
    )
    style.addLayer(
        CircleLayer("$ME-dot", ME).withProperties(
            PropertyFactory.circleRadius(7f),
            PropertyFactory.circleColor(LOCATION_BLUE),
            PropertyFactory.circleStrokeColor(paper),
            PropertyFactory.circleStrokeWidth(3f),
        ),
    )
    // "case" needs a boolean; a bare get() is an untyped value and makes the whole layer invalid.
    val selected = Expression.toBool(Expression.get("selected"))
    style.addLayer(
        SymbolLayer(PIN_LABELS, PINS).withFilter(Expression.not(Expression.has("point_count"))).withProperties(
            PropertyFactory.iconImage(Expression.get("icon")),
            PropertyFactory.iconAnchor("bottom"),
            PropertyFactory.iconAllowOverlap(true),
            PropertyFactory.iconIgnorePlacement(true),
            // The selected bubble always draws on top of its neighbours.
            PropertyFactory.symbolSortKey(Expression.switchCase(selected, Expression.literal(1f), Expression.literal(0f))),
        ),
    )
    if (cluster) {
        val count = Expression.toNumber(Expression.get("point_count"))
        style.addLayer(
            CircleLayer(CLUSTERS, PINS).withFilter(Expression.has("point_count")).withProperties(
                PropertyFactory.circleColor(PikzuTokens.Accent.toArgb()),
                PropertyFactory.circleRadius(Expression.step(count, Expression.literal(18f), Expression.stop(10, 22f), Expression.stop(40, 27f))),
                PropertyFactory.circleStrokeColor(paper),
                PropertyFactory.circleStrokeWidth(3f),
            ),
        )
        style.addLayer(
            SymbolLayer("$CLUSTERS-count", PINS).withFilter(Expression.has("point_count")).withProperties(
                PropertyFactory.textField(Expression.toString(Expression.get("point_count_abbreviated"))),
                PropertyFactory.textFont(arrayOf("Noto Sans Bold")),
                PropertyFactory.textSize(14f),
                PropertyFactory.textColor(PikzuTokens.Ink.toArgb()),
                PropertyFactory.textAllowOverlap(true),
                PropertyFactory.textIgnorePlacement(true),
            ),
        )
    }
}

private fun bubbleId(label: String, selected: Boolean) = "pikzu-bubble:$label:$selected"

/**
 * Price bubble marker (like hotel prices on Google Maps): a rounded pill with a small pointer and a
 * soft shadow. White with ink text; the selected one is filled (ink in light mode, marigold in dark).
 */
internal fun priceBubble(label: String, selected: Boolean, dark: Boolean, density: Float): Bitmap {
    val ink = PikzuTokens.Ink.toArgb()
    val accent = PikzuTokens.Accent.toArgb()
    val fill = when {
        selected && dark -> accent
        selected -> ink
        else -> android.graphics.Color.WHITE
    }
    val textColor = if (selected && !dark) android.graphics.Color.WHITE else ink
    val text = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = textColor
        textSize = (if (selected) 14f else 13f) * density
        typeface = Typeface.create(Typeface.DEFAULT, Typeface.BOLD)
    }
    val padX = 10f * density
    val padY = 6f * density
    val tail = 6f * density
    val shadow = 4f * density
    val bounds = Rect().also { text.getTextBounds(label, 0, label.length, it) }
    val w = bounds.width() + 2 * padX
    val h = text.fontMetrics.let { it.descent - it.ascent } + 2 * padY
    val bmp = Bitmap.createBitmap((w + 2 * shadow).toInt() + 1, (h + tail + 2 * shadow).toInt() + 1, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bmp)
    val body = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = fill
        setShadowLayer(shadow * 0.8f, 0f, density, 0x40000000)
    }
    val left = shadow
    val top = shadow * 0.6f
    val path = Path().apply {
        addRoundRect(RectF(left, top, left + w, top + h), h / 2, h / 2, Path.Direction.CW)
        val cx = left + w / 2
        moveTo(cx - tail, top + h - 1)
        lineTo(cx, top + h + tail)
        lineTo(cx + tail, top + h - 1)
        close()
    }
    canvas.drawPath(path, body)
    if (!selected) {
        val outline = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.STROKE
            strokeWidth = density * 0.75f
            color = 0x1F000000
        }
        canvas.drawRoundRect(RectF(left, top, left + w, top + h), h / 2, h / 2, outline)
    }
    canvas.drawText(label, left + padX - bounds.left, top + padY - text.fontMetrics.ascent, text)
    return bmp
}

// ---- location ---------------------------------------------------------------------------------

fun hasCoarseLocation(context: Context): Boolean =
    context.checkSelfPermission(android.Manifest.permission.ACCESS_COARSE_LOCATION) == android.content.pm.PackageManager.PERMISSION_GRANTED

/**
 * Coarse fix (network first): a fresh fix where the platform offers one, else the last known one.
 * Calls back with null without permission or providers. No Play Services needed.
 */
@SuppressLint("MissingPermission")
fun requestCoarseLocation(context: Context, onResult: (GeoPoint?) -> Unit) {
    if (!hasCoarseLocation(context)) return onResult(null)
    val manager = context.getSystemService(LocationManager::class.java)
    val provider = listOf(LocationManager.NETWORK_PROVIDER, LocationManager.GPS_PROVIDER, LocationManager.PASSIVE_PROVIDER)
        .firstOrNull { runCatching { manager.isProviderEnabled(it) }.getOrDefault(false) }
        ?: return onResult(null)
    val last = runCatching { manager.getLastKnownLocation(provider) }.getOrNull()
    val done = AtomicBoolean(false)
    fun deliver(l: android.location.Location?) {
        if (done.compareAndSet(false, true)) onResult((l ?: last)?.let { GeoPoint(it.latitude, it.longitude) })
    }
    if (Build.VERSION.SDK_INT >= 30) {
        val cancel = CancellationSignal()
        manager.getCurrentLocation(provider, cancel, context.mainExecutor) { deliver(it) }
        // A fresh fix can take ages indoors: after 4 s settle for the last known one (or none).
        Handler(Looper.getMainLooper()).postDelayed({
            if (!done.get()) {
                cancel.cancel()
                deliver(null)
            }
        }, 4_000)
    } else {
        deliver(last)
    }
}
