package com.pikzu.feature.discover

import android.Manifest
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.gestures.snapping.rememberSnapFlingBehavior
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ViewList
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Map
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.Badge
import androidx.compose.material3.BadgedBox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.FilterChip
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import coil3.compose.AsyncImage
import com.pikzu.core.designsystem.BackButton
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.categoryIcon
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.designsystem.glass
import com.pikzu.core.maps.GeoBounds
import com.pikzu.core.maps.GeoPoint
import com.pikzu.core.maps.Kathmandu
import com.pikzu.core.maps.MapPin
import com.pikzu.core.maps.PikzuMap
import com.pikzu.core.maps.hasCoarseLocation
import com.pikzu.core.maps.inNepal
import com.pikzu.core.maps.requestCoarseLocation
import com.pikzu.core.network.Category
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.thumbUrl
import com.pikzu.core.network.userMessage
import kotlinx.coroutines.Job
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.distinctUntilChanged
import kotlinx.coroutines.launch
import org.koin.compose.viewmodel.koinViewModel

/** "Rs 1.2k" style price for map pins: short enough that neighbouring pins don't collide. */
fun pinPrice(paisa: Long): String {
    val rupees = paisa / 100
    return when {
        rupees < 1_000 -> "Rs $rupees"
        rupees < 100_000 -> "Rs " + "%.1fk".format(rupees / 1_000.0).replace(".0k", "k")
        else -> "Rs " + "%.1fL".format(rupees / 100_000.0).replace(".0L", "L")
    }
}

/** Map filters (prices in rupees). */
data class MapFilters(
    val query: String = "",
    val category: String? = null,
    val minPrice: Int? = null,
    val maxPrice: Int? = null,
    val sort: String = "nearest",
) {
    /** Refinements shown as a badge on the filter button (search and category show on their own). */
    val count: Int get() = (if (minPrice != null || maxPrice != null) 1 else 0) + (if (sort != "nearest") 1 else 0)
}

/** Price presets for the filter sheet, in rupees. */
val MAP_PRICE_PRESETS = listOf(
    "Under Rs 1,000" to (null to 1_000),
    "Rs 1k–5k" to (1_000 to 5_000),
    "Rs 5k–20k" to (5_000 to 20_000),
    "Rs 20k+" to (20_000 to null),
)

data class NearbyMapState(
    val me: GeoPoint? = null,
    val items: List<ListingCard> = emptyList(),
    /** All matching items in view ([items] holds the nearest page of them). */
    val total: Int = 0,
    val loading: Boolean = true,
    val error: String? = null,
    /** True when we show Kathmandu because the user's location is unknown or outside Nepal. */
    val fallback: Boolean = false,
    /** Where the camera starts: the user, or Kathmandu. */
    val view: GeoPoint = Kathmandu,
    val filters: MapFilters = MapFilters(),
    val categories: List<Category> = emptyList(),
)

class NearbyMapViewModel(private val api: PikzuApi) : ViewModel() {
    var state by mutableStateOf(NearbyMapState())
        private set
    private var bounds: GeoBounds? = null
    private var load: Job? = null

    init {
        viewModelScope.launch { apiCall { api.categories() }.onSuccess { state = state.copy(categories = it) } }
    }

    fun locate(point: GeoPoint?) {
        val usable = point?.takeIf(::inNepal)
        state = state.copy(me = usable, fallback = usable == null, view = usable ?: Kathmandu)
    }

    /** The camera settled: load what's in view (debounced so a fling loads once). */
    fun onArea(area: GeoBounds) {
        bounds = area
        reload(debounceMs = 300)
    }

    fun setFilters(filters: MapFilters) {
        if (filters == state.filters) return
        state = state.copy(filters = filters)
        reload()
    }

    private fun reload(debounceMs: Long = 0) {
        val area = bounds ?: return
        load?.cancel()
        load = viewModelScope.launch {
            if (debounceMs > 0) delay(debounceMs)
            state = state.copy(loading = true, error = null)
            val f = state.filters
            apiCall { api.mapItems(area.south, area.west, area.north, area.east, f.query, f.category, f.minPrice, f.maxPrice, f.sort) }
                .onSuccess { page -> state = state.copy(items = page.items.filter { it.area != null }, total = page.total, loading = false) }
                .onFailure { state = state.copy(loading = false, error = it.userMessage()) }
        }
    }
}

/**
 * The map: price pins for items in view (grouped into numbered bubbles when crowded), reloaded as
 * you pan and zoom. Search, category chips and a filter sheet (price, sort) narrow it; a snapping
 * rail of cards and a full list show what's here. Locations are the approximate (~1 km) areas
 * the API shares, never a seller's exact address.
 */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun NearbyMapScreen(onBack: () -> Unit, onOpenListing: (ListingCard) -> Unit, viewModel: NearbyMapViewModel = koinViewModel()) {
    val context = LocalContext.current
    val state = viewModel.state
    val filters = state.filters
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
        if (granted) requestCoarseLocation(context, viewModel::locate) else viewModel.locate(null)
    }
    fun locateMe() {
        if (hasCoarseLocation(context)) requestCoarseLocation(context, viewModel::locate) else permission.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
    }
    LaunchedEffect(Unit) { locateMe() }

    var selected by remember { mutableStateOf<String?>(null) }
    // Where the camera flies when "my location" is tapped (a tiny zoom nudge makes it re-fly).
    var focus by remember { mutableStateOf<Pair<GeoPoint, Double>?>(null) }
    // Last settled camera, so "zoom out" can step back from wherever the user is.
    var camera by remember { mutableStateOf<Pair<GeoPoint, Double>?>(null) }
    var showFilters by remember { mutableStateOf(false) }
    var showList by remember { mutableStateOf(false) }
    val rail = rememberLazyListState()
    val scope = rememberCoroutineScope()

    // Swiping the rail selects the card that settles at its start (its pin is highlighted).
    LaunchedEffect(rail, state.items) {
        snapshotFlow { rail.isScrollInProgress to (rail.layoutInfo.visibleItemsInfo.minByOrNull { kotlin.math.abs(it.offset) }?.index ?: 0) }
            .distinctUntilChanged()
            .collect { (moving, index) ->
                if (moving) return@collect
                state.items.getOrNull(index)?.let { if (index > 0 || selected != null) selected = it.id }
            }
    }

    Box(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.background)) {
        val (center, zoom) = focus ?: (state.view to 13.2)
        PikzuMap(
            center = center,
            zoom = zoom,
            modifier = Modifier.fillMaxSize(),
            pins = state.items.mapNotNull { c -> c.area?.let { MapPin(c.id, GeoPoint(it.lat, it.lng), pinPrice(c.nowPaisa)) } },
            selectedPin = selected,
            me = state.me,
            cluster = true,
            onCameraIdle = { area, z ->
                camera = GeoPoint((area.south + area.north) / 2, (area.west + area.east) / 2) to z
                viewModel.onArea(area)
            },
            onPinClick = { id ->
                selected = id
                val index = state.items.indexOfFirst { it.id == id }
                if (index >= 0) scope.launch { rail.animateScrollToItem(index) }
            },
        )

        // Top: back, search, filters; category chips; what's in view.
        Column(Modifier.fillMaxWidth().statusBarsPadding().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                BackButton(onBack, onMedia = true, gap = 0.dp)
                MapSearchField(filters.query, Modifier.weight(1f)) { viewModel.setFilters(filters.copy(query = it)) }
                BadgedBox(badge = { if (filters.count > 0) Badge { Text(filters.count.toString()) } }) {
                    IconButton(onClick = { showFilters = true }, modifier = Modifier.size(48.dp).glass()) {
                        Icon(Icons.Rounded.Tune, contentDescription = "Filters", tint = Color.White)
                    }
                }
            }
            LazyRow(contentPadding = PaddingValues(horizontal = 12.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                item(key = "all") { MapChip("All", null, filters.category == null) { viewModel.setFilters(filters.copy(category = null)) } }
                items(state.categories, key = { it.slug }) { c ->
                    MapChip(c.name.en, categoryIcon(c.slug), filters.category == c.slug) {
                        viewModel.setFilters(filters.copy(category = if (filters.category == c.slug) null else c.slug))
                    }
                }
            }
            val empty = !state.loading && state.error == null && state.total == 0
            Row(
                Modifier.align(Alignment.CenterHorizontally).glass(CircleShape)
                    .then(
                        if (empty) {
                            Modifier.expressiveClickable {
                                val (c, z) = camera ?: (state.view to 13.2)
                                focus = c to (z - 3).coerceAtLeast(6.5)
                            }
                        } else {
                            Modifier
                        },
                    )
                    .padding(horizontal = 14.dp, vertical = 7.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                if (state.loading) LoadingIndicator(Modifier.size(18.dp), color = Color.White)
                Text(
                    when {
                        state.error != null -> state.error
                        state.loading && state.items.isEmpty() -> "Finding items…"
                        state.total == 0 -> "Nothing here · tap to zoom out"
                        state.total == 1 -> "1 item in this area"
                        state.total > state.items.size -> "${state.total} items here · ${state.items.size} nearest shown"
                        else -> "${state.total} items in this area"
                    },
                    color = Color.White,
                    style = MaterialTheme.typography.labelLarge,
                    maxLines = 1,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }

        // Bottom: map actions over the card rail.
        Column(
            Modifier.align(Alignment.BottomCenter).fillMaxWidth().navigationBarsPadding().padding(bottom = 16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Row(Modifier.fillMaxWidth().padding(horizontal = 16.dp), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                if (state.fallback) MapPill("Around Kathmandu", Icons.Rounded.Map) {}
                Spacer(Modifier.weight(1f))
                if (state.items.isNotEmpty()) MapPill("List", Icons.AutoMirrored.Rounded.ViewList) { showList = true }
                IconButton(
                    onClick = {
                        selected = null
                        locateMe()
                        focus = (state.me ?: Kathmandu) to (13.2 + (System.nanoTime() % 7) * 0.00001)
                    },
                    modifier = Modifier.size(48.dp).glass(),
                ) { Icon(Icons.Rounded.MyLocation, contentDescription = "My location", tint = Color.White) }
            }
            AnimatedVisibility(
                state.items.isNotEmpty(),
                enter = slideInVertically { it / 2 } + fadeIn(),
                exit = slideOutVertically { it / 2 } + fadeOut(),
            ) {
                LazyRow(
                    Modifier.fillMaxWidth(),
                    state = rail,
                    flingBehavior = rememberSnapFlingBehavior(rail),
                    contentPadding = PaddingValues(horizontal = 16.dp),
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    itemsIndexed(state.items, key = { _, c -> c.id }) { _, card ->
                        MapCard(card, selected = card.id == selected, Modifier.width(300.dp)) {
                            ListingPeek.put(card)
                            onOpenListing(card)
                        }
                    }
                }
            }
        }
    }

    if (showFilters) {
        MapFilterSheet(filters, onApply = { viewModel.setFilters(it); showFilters = false }, onDismiss = { showFilters = false })
    }
    if (showList) {
        ModalBottomSheet(onDismissRequest = { showList = false }, sheetState = rememberModalBottomSheetState()) {
            // Search within what's on the map: title, shop, username, city, hashtags.
            var find by remember { mutableStateOf("") }
            val shown = remember(find, state.items) { filterMapItems(state.items, find) }
            Text(
                if (state.total > state.items.size) "${state.items.size} nearest of ${state.total}" else "${state.items.size} in this area",
                Modifier.padding(horizontal = 20.dp, vertical = 4.dp),
                style = MaterialTheme.typography.titleMedium,
            )
            OutlinedTextField(
                find,
                { find = it.take(60) },
                Modifier.fillMaxWidth().padding(horizontal = 16.dp),
                placeholder = { Text("Search these items or shops") },
                leadingIcon = { Icon(Icons.Rounded.Search, null) },
                trailingIcon = { if (find.isNotEmpty()) IconButton(onClick = { find = "" }) { Icon(Icons.Rounded.Close, "Clear") } },
                singleLine = true,
                shape = CircleShape,
            )
            if (shown.isEmpty()) Text("No matches here", Modifier.padding(20.dp), color = MaterialTheme.colorScheme.onSurfaceVariant)
            LazyColumn(contentPadding = PaddingValues(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                items(shown, key = { it.id }) { card ->
                    MapCard(card, selected = card.id == selected, Modifier.fillMaxWidth()) {
                        showList = false
                        ListingPeek.put(card)
                        onOpenListing(card)
                    }
                }
            }
        }
    }
}

@Composable
private fun MapSearchField(value: String, modifier: Modifier, onSubmit: (String) -> Unit) {
    var text by remember(value) { mutableStateOf(value) }
    val focus = LocalFocusManager.current
    Row(
        modifier.height(48.dp).glass(CircleShape).padding(start = 14.dp, end = 4.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(Icons.Rounded.Search, null, Modifier.size(20.dp), tint = Color.White)
        Box(Modifier.weight(1f)) {
            if (text.isEmpty()) Text("Search this area", color = Color.White.copy(alpha = 0.7f), style = MaterialTheme.typography.bodyLarge)
            BasicTextField(
                text,
                { text = it.take(80) },
                singleLine = true,
                textStyle = MaterialTheme.typography.bodyLarge.copy(color = Color.White),
                cursorBrush = SolidColor(Color.White),
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                keyboardActions = KeyboardActions(onSearch = {
                    focus.clearFocus()
                    onSubmit(text.trim())
                }),
                modifier = Modifier.fillMaxWidth(),
            )
        }
        if (text.isNotEmpty()) {
            IconButton(
                onClick = {
                    text = ""
                    focus.clearFocus()
                    onSubmit("")
                },
                modifier = Modifier.size(40.dp),
            ) { Icon(Icons.Rounded.Close, "Clear search", tint = Color.White) }
        }
    }
}

@Composable
private fun MapChip(label: String, icon: ImageVector?, on: Boolean, onClick: () -> Unit) {
    val ink = if (on) Pikzu.colors.onMarigold else Color.White
    Row(
        Modifier.height(38.dp)
            .then(if (on) Modifier.clip(CircleShape).background(Pikzu.colors.marigold) else Modifier.glass(CircleShape))
            .expressiveClickable(onClick = onClick)
            .padding(horizontal = 14.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(6.dp),
    ) {
        if (icon != null) Icon(icon, null, Modifier.size(18.dp), tint = ink)
        Text(label, color = ink, style = MaterialTheme.typography.labelLarge, maxLines = 1)
    }
}

@Composable
private fun MapPill(label: String, icon: ImageVector, onClick: () -> Unit) {
    Row(
        Modifier.height(48.dp).glass(CircleShape).expressiveClickable(onClick = onClick).padding(horizontal = 16.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Icon(icon, null, Modifier.size(20.dp), tint = Color.White)
        Text(label, color = Color.White, style = MaterialTheme.typography.labelLarge)
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalLayoutApi::class)
@Composable
private fun MapFilterSheet(current: MapFilters, onApply: (MapFilters) -> Unit, onDismiss: () -> Unit) {
    var sort by remember { mutableStateOf(current.sort) }
    var min by remember { mutableStateOf(current.minPrice?.toString().orEmpty()) }
    var max by remember { mutableStateOf(current.maxPrice?.toString().orEmpty()) }
    val minN = min.toIntOrNull()
    val maxN = max.toIntOrNull()
    val invalid = minN != null && maxN != null && minN > maxN
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)) {
        Column(
            Modifier.fillMaxWidth().padding(horizontal = 20.dp).padding(bottom = 24.dp).navigationBarsPadding().imePadding(),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text("Filters", style = MaterialTheme.typography.titleLarge, modifier = Modifier.weight(1f))
                TextButton(onClick = {
                    sort = "nearest"
                    min = ""
                    max = ""
                }) { Text("Reset") }
            }
            Text("Sort by", style = MaterialTheme.typography.titleSmall)
            val sorts = listOf("nearest" to "Nearest", "cheapest" to "Cheapest", "newest" to "Newest")
            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                sorts.forEachIndexed { i, (key, label) ->
                    SegmentedButton(selected = sort == key, onClick = { sort = key }, shape = SegmentedButtonDefaults.itemShape(i, sorts.size)) { Text(label) }
                }
            }
            Text("Price", style = MaterialTheme.typography.titleSmall)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                MAP_PRICE_PRESETS.forEach { (label, range) ->
                    val on = minN == range.first && maxN == range.second
                    FilterChip(
                        selected = on,
                        onClick = {
                            min = if (on) "" else range.first?.toString().orEmpty()
                            max = if (on) "" else range.second?.toString().orEmpty()
                        },
                        label = { Text(label) },
                    )
                }
            }
            Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                OutlinedTextField(
                    min,
                    { min = it.filter(Char::isDigit).take(9) },
                    Modifier.weight(1f),
                    label = { Text("Min Rs") },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                )
                OutlinedTextField(
                    max,
                    { max = it.filter(Char::isDigit).take(9) },
                    Modifier.weight(1f),
                    label = { Text("Max Rs") },
                    singleLine = true,
                    isError = invalid,
                    supportingText = { if (invalid) Text("Max is below min") },
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                )
            }
            PikzuButton(
                "Show items",
                { onApply(current.copy(sort = sort, minPrice = minN, maxPrice = maxN)) },
                enabled = !invalid,
                style = PikzuButtonStyle.Marigold,
            )
        }
    }
}

@Composable
private fun MapCard(card: ListingCard, selected: Boolean, modifier: Modifier, onClick: () -> Unit) {
    val shape = RoundedCornerShape(22.dp)
    Row(
        modifier
            .clip(shape)
            .background(MaterialTheme.colorScheme.surfaceContainerLowest)
            .then(if (selected) Modifier.border(2.dp, Pikzu.colors.marigold, shape) else Modifier)
            .expressiveClickable(onClick = onClick)
            .padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        AsyncImage(
            card.thumbUrl(240),
            contentDescription = null,
            contentScale = ContentScale.Crop,
            modifier = Modifier.size(width = 72.dp, height = 90.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh),
        )
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(formatNpr(card.nowPaisa), style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.ExtraBold)
                if (card.salePricePaisa != null) {
                    Text(
                        formatNpr(card.pricePaisa),
                        style = MaterialTheme.typography.labelMedium.copy(textDecoration = TextDecoration.LineThrough),
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
            Text(card.title, style = MaterialTheme.typography.bodyMedium, maxLines = 2, overflow = TextOverflow.Ellipsis)
            Text(
                listOfNotNull(card.city, "@${card.seller.handle}").joinToString(" · "),
                style = MaterialTheme.typography.labelMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
            )
        }
    }
}

/**
 * Items whose title, shop name, username, city or hashtags contain every word of [query]
 * (case- and accent-insensitive). Blank shows all.
 */
fun filterMapItems(items: List<ListingCard>, query: String): List<ListingCard> {
    val words = fold(query).split(' ').filter(String::isNotBlank)
    if (words.isEmpty()) return items
    return items.filter { c ->
        val text = fold(listOfNotNull(c.title, c.seller.displayName, c.seller.handle, c.city, c.hashtags.joinToString(" ")).joinToString(" "))
        words.all { it in text }
    }
}

private fun fold(s: String) = java.text.Normalizer.normalize(s, java.text.Normalizer.Form.NFKD)
    .replace(Regex("\\p{Mn}+"), "").lowercase().replace('@', ' ').replace('#', ' ')

