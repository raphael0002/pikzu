package com.pikzu.feature.discover

import androidx.compose.ui.draw.clip
import androidx.compose.foundation.background
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.PhotoCamera
import androidx.compose.ui.platform.LocalContext
import com.pikzu.core.designsystem.CropSpec
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.designsystem.BackButton
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.Surface
import androidx.compose.material3.SuggestionChip
import androidx.compose.foundation.lazy.items
import androidx.compose.material3.HorizontalDivider
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.lazy.staggeredgrid.rememberLazyStaggeredGridState
import androidx.compose.foundation.lazy.staggeredgrid.items
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridItemSpan
import androidx.compose.foundation.lazy.staggeredgrid.StaggeredGridCells
import androidx.compose.foundation.lazy.staggeredgrid.LazyVerticalStaggeredGrid
import com.pikzu.core.designsystem.SearchField
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.rounded.ArrowDropDown
import androidx.compose.material.icons.rounded.Category
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.History
import androidx.compose.material.icons.rounded.NorthWest
import androidx.compose.material.icons.rounded.Search
import androidx.compose.material.icons.rounded.SearchOff
import androidx.compose.material.icons.rounded.Tune
import androidx.compose.material3.AssistChip
import androidx.compose.material3.FilterChip
import androidx.compose.material3.FilterChipDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.OutlinedTextFieldDefaults
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.runtime.snapshotFlow
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.focus.FocusRequester
import androidx.compose.ui.focus.focusRequester
import kotlinx.coroutines.delay
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.ListingTileSkeleton
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.SectionHeader
import com.pikzu.core.designsystem.expressiveClickable
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.network.SearchFilters
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

private val SORTS = listOf("relevance" to "Best match", "newest" to "Newest", "price_asc" to "Price: low to high", "price_desc" to "Price: high to low")
private val SIZES = listOf("XS", "S", "M", "L", "XL", "XXL", "Free size")
private val CONDITIONS = listOf("new", "new_with_tags", "like_new", "good", "fair")

/** Same list as the web filters (delivery is Nepal-wide). */
private val CITIES = listOf("Kathmandu", "Lalitpur", "Bhaktapur", "Pokhara", "Chitwan", "Butwal", "Biratnagar", "Dharan")
private const val PRICE_MAX = 50_000

// ---- rules --------------------------------------------------------------------------------------

/** "Price", "Under Rs 2,000", "Over Rs 500", "Rs 500–2,000" (whole rupees in, lakh grouping out). */
fun priceLabel(min: Int?, max: Int?): String = when {
    min == null && max == null -> "Price"
    min == null -> "Under ${formatNpr(max!! * 100L)}"
    max == null -> "Over ${formatNpr(min * 100L)}"
    else -> "${formatNpr(min * 100L)}–${formatNpr(max * 100L).removePrefix("Rs ")}"
}

/** Categories whose name or slug contains the query (2+ letters), for type-ahead suggestions. */
fun suggestCategories(query: String, categories: List<Pair<String, String>>): List<Pair<String, String>> {
    val q = query.trim().lowercase()
    if (q.length < 2) return emptyList()
    return categories.filter { (slug, name) -> q in slug.lowercase() || q in name.lowercase() }
}

fun hasMore(loaded: Int, total: Int): Boolean = loaded in 1 until total

private enum class FilterSection { All, Category, Price, Size, Condition, City, Sort }

// ---- screen -------------------------------------------------------------------------------------

/**
 * Search: live results as you type (debounced), type-ahead category suggestions and recent
 * searches, and a sticky row of filter chips — each opens just its own options; "Filters" opens all.
 */
@Composable
fun SearchScreen(
    initialCategory: String?,
    onBack: () -> Unit,
    onOpenListing: OpenListing,
    openFilters: Boolean = false,
    initialQuery: String? = null,
    onOpenShop: (String) -> Unit = {},
    viewModel: SearchViewModel = koinViewModel(key = "search-$initialCategory-$initialQuery") { parametersOf(initialCategory, initialQuery) },
) {
    val state = viewModel.state
    val focus = remember { FocusRequester() }
    val keyboard = LocalSoftwareKeyboardController.current
    var section by rememberSaveable { mutableStateOf(if (openFilters) FilterSection.All else null) }
    LaunchedEffect(Unit) {
        if (initialCategory == null && initialQuery == null && !openFilters) {
            // Raise the keyboard after the page has slid in: building the page and animating the
            // IME in the same frames is what dropped frames on open.
            delay(SEARCH_FOCUS_DELAY_MS)
            focus.requestFocus()
        }
    }
    val categoryName = state.categories.firstOrNull { it.first == state.filters.category }?.second

    Column(Modifier.fillMaxSize().statusBarsPadding()) {
        Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 12.dp, top = 8.dp), verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            SearchField(
                value = state.query,
                onValueChange = viewModel::onQuery,
                placeholder = categoryName?.let { "Search in $it" } ?: "Jackets, sneakers, shops…",
                modifier = Modifier.weight(1f).focusRequester(focus),
                onSearch = {
                    viewModel.submit()
                    keyboard?.hide()
                },
            )
            // Search by photo: pick one, crop square, find look-alike items.
            val context = LocalContext.current
            val pickPhoto = rememberPhotoPicker(
                CropSpec.Avatar.copy(round = false, longEdge = 512),
                onPhoto = {
                    keyboard?.hide()
                    viewModel.searchByPhoto(it)
                },
                onError = { com.pikzu.core.designsystem.Toasts.error(it) },
            )
            IconButton(onClick = pickPhoto) { Icon(Icons.Rounded.PhotoCamera, "Search by photo") }
        }
        Spacer(Modifier.height(8.dp))

        // Result types edge to edge, then the filters for item results (web parity).
        if (state.searched || state.query.isNotBlank()) {
            SearchTabs(state.tab, viewModel::setTab)
            Spacer(Modifier.height(10.dp))
        }
        if (state.searched && (state.tab == SearchTab.Top || state.tab == SearchTab.Videos)) FilterBar(state.filters, categoryName) { section = it }
        if (state.loading) {
            LinearWavyProgressIndicator(Modifier.fillMaxWidth().padding(horizontal = 20.dp, vertical = 6.dp))
        } else {
            Spacer(Modifier.height(10.dp))
        }

        val grid = rememberLazyStaggeredGridState()
        LaunchedEffect(grid) {
            snapshotFlow { grid.layoutInfo.visibleItemsInfo.lastOrNull()?.index ?: 0 }
                .collect { last -> if (last >= grid.layoutInfo.totalItemsCount - 6) viewModel.loadMore() }
        }
        LazyVerticalStaggeredGrid(
            columns = StaggeredGridCells.Fixed(2),
            state = grid,
            modifier = Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 32.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
            verticalItemSpacing = 20.dp,
        ) {
            item(span = StaggeredGridItemSpan.FullLine) { ErrorText(state.error) }
            when {
                !state.searched && state.loading -> items(4) { ListingTileSkeleton() }
                !state.searched -> item(span = StaggeredGridItemSpan.FullLine) {
                    Suggestions(
                        query = state.query,
                        recent = state.recent,
                        categories = state.categories,
                        trending = state.trendingTags,
                        onSearch = { viewModel.submit(it) },
                        onCategory = { slug -> viewModel.setFilters(state.filters.copy(category = slug)) },
                        onClear = viewModel::clearRecent,
                    )
                }
                state.tab == SearchTab.Shops -> {
                    if (state.shops.isEmpty()) {
                        item(span = StaggeredGridItemSpan.FullLine) { EmptyState(Icons.Rounded.SearchOff, "No shops found", "Try part of the name or username.") }
                    }
                    items(state.shops, key = { "shop-${it.handle}" }, span = { StaggeredGridItemSpan.FullLine }) { ShopRow(it) { onOpenShop(it.handle) } }
                }
                state.tab == SearchTab.Hashtags -> {
                    if (state.hashtags.isEmpty()) {
                        item(span = StaggeredGridItemSpan.FullLine) { EmptyState(Icons.Rounded.SearchOff, "No hashtags found", "Try a shorter word.") }
                    }
                    items(state.hashtags, key = { "tag-${it.tag}" }, span = { StaggeredGridItemSpan.FullLine }) { tag ->
                        HashtagRow(tag) {
                            viewModel.onQuery("#${tag.tag}")
                            viewModel.setTab(SearchTab.Videos)
                            viewModel.submit("#${tag.tag}")
                        }
                    }
                }
                state.results.isEmpty() && state.shops.isEmpty() -> item(span = StaggeredGridItemSpan.FullLine) {
                    EmptyState(
                        Icons.Rounded.SearchOff,
                        "No matches yet",
                        "Try a broader word or fewer filters. New items drop every day.",
                        action = if (state.filters.active > 0) "Clear filters" else null,
                        onAction = { viewModel.setFilters(SearchFilters(category = state.filters.category)) },
                    )
                }
                else -> {
                    // Top: matching shops first (like TikTok's "Users" row), then videos.
                    if (state.tab == SearchTab.Top && state.shops.isNotEmpty()) {
                        item(span = StaggeredGridItemSpan.FullLine, key = "top-shops") {
                            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically) {
                                    Text("Shops", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                    TextButton(onClick = { viewModel.setTab(SearchTab.Shops) }) { Text("See all") }
                                }
                                state.shops.take(3).forEach { shop -> ShopRow(shop) { onOpenShop(shop.handle) } }
                                if (state.results.isNotEmpty()) Text("Videos", style = MaterialTheme.typography.titleMedium)
                            }
                        }
                    }
                    if (state.related.isNotEmpty()) {
                        item(span = StaggeredGridItemSpan.FullLine, key = "related") {
                            RelatedSearches(state.related) {
                                viewModel.submit(it)
                                keyboard?.hide()
                            }
                        }
                    }
                    item(span = StaggeredGridItemSpan.FullLine) {
                        if (state.relaxed) {
                            RelaxedNotice()
                        } else {
                            val q = state.query.trim()
                            MutedText(
                                "Showing ${state.total} ${if (state.total == 1) "result" else "results"}" +
                                    (if (q.isNotEmpty()) " for “$q”" else categoryName?.let { " in $it" }.orEmpty()),
                            )
                        }
                    }
                    items(state.results, key = { it.id }) { card ->
                        CardTile(card, "search", onOpenListing, onSave = null, modifier = Modifier.animateItem(), aspectRatio = tileRatio(card.id))
                    }
                    if (state.loadingMore) {
                        item(span = StaggeredGridItemSpan.FullLine) {
                            Box(Modifier.fillMaxWidth().padding(8.dp), contentAlignment = Alignment.Center) { LoadingIndicator(Modifier.size(40.dp)) }
                        }
                    }
                }
            }
        }
    }

    section?.let { open ->
        FilterSheet(
            section = open,
            initial = state.filters,
            categories = state.categories,
            onDismiss = { section = null },
            onApply = {
                viewModel.setFilters(it)
                section = null
            },
        )
    }
}

@Composable
private fun FilterBar(filters: SearchFilters, categoryName: String?, onOpen: (FilterSection) -> Unit) {
    LazyRow(contentPadding = PaddingValues(horizontal = 16.dp, vertical = 2.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        item { FilterPill(if (filters.active > 0) "Filters · ${filters.active}" else "Filters", filters.active > 0, Icons.Rounded.Tune, dropdown = false) { onOpen(FilterSection.All) } }
        item { FilterPill(categoryName ?: "Category", filters.category != null) { onOpen(FilterSection.Category) } }
        item { FilterPill(priceLabel(filters.minPrice, filters.maxPrice), filters.minPrice != null || filters.maxPrice != null) { onOpen(FilterSection.Price) } }
        item { FilterPill(filters.size?.let { "Size $it" } ?: "Size", filters.size != null) { onOpen(FilterSection.Size) } }
        item { FilterPill(filters.condition?.let(::humanize) ?: "Condition", filters.condition != null) { onOpen(FilterSection.Condition) } }
        item { FilterPill(filters.city ?: "Location", filters.city != null) { onOpen(FilterSection.City) } }
        item { FilterPill(SORTS.first { it.first == filters.sort }.second, filters.sort != "relevance") { onOpen(FilterSection.Sort) } }
    }
}

@Composable
private fun FilterPill(label: String, active: Boolean, icon: ImageVector? = null, dropdown: Boolean = true, onClick: () -> Unit) {
    FilterChip(
        selected = active,
        onClick = onClick,
        label = { Text(label, style = MaterialTheme.typography.labelLarge, maxLines = 1) },
        leadingIcon = icon?.let { { Icon(it, null, Modifier.size(18.dp)) } },
        trailingIcon = if (dropdown) ({ Icon(Icons.Rounded.ArrowDropDown, null, Modifier.size(18.dp)) }) else null,
        shape = CircleShape,
        colors = FilterChipDefaults.filterChipColors(
            containerColor = MaterialTheme.colorScheme.surfaceContainerLowest,
            selectedContainerColor = MaterialTheme.colorScheme.primary,
            selectedLabelColor = MaterialTheme.colorScheme.onPrimary,
            selectedLeadingIconColor = MaterialTheme.colorScheme.onPrimary,
            selectedTrailingIconColor = MaterialTheme.colorScheme.onPrimary,
        ),
        border = FilterChipDefaults.filterChipBorder(
            enabled = true,
            selected = active,
            borderColor = MaterialTheme.colorScheme.outlineVariant,
            selectedBorderColor = MaterialTheme.colorScheme.primary,
        ),
        modifier = Modifier.height(40.dp),
    )
}

@Composable
private fun Suggestions(
    query: String,
    recent: List<String>,
    categories: List<Pair<String, String>>,
    trending: List<String>,
    onSearch: (String) -> Unit,
    onCategory: (String) -> Unit,
    onClear: () -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (query.isNotBlank()) {
            SuggestionRow(Icons.Rounded.Search, "Search “${query.trim()}”") { onSearch(query) }
            suggestCategories(query, categories).forEach { (slug, name) ->
                SuggestionRow(Icons.Rounded.Category, name, "Category") { onCategory(slug) }
            }
        }
        if (recent.isNotEmpty()) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                SectionHeader("Recent", Modifier.weight(1f))
                TextButton(onClick = onClear) { Text("Clear") }
            }
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                recent.forEach { q -> AssistChip(onClick = { onSearch(q) }, label = { Text(q) }, leadingIcon = { Icon(Icons.Rounded.History, null) }, shape = CircleShape) }
            }
        }
        if (query.isBlank() && trending.isNotEmpty()) {
            SectionHeader("Trending tags")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                trending.forEach { tag ->
                    SuggestionChip(onClick = { onSearch("#$tag") }, label = { Text("#$tag") }, shape = CircleShape)
                }
            }
        }
        if (query.isBlank() && categories.isNotEmpty()) {
            SectionHeader("Browse categories")
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                categories.forEach { (slug, name) -> AssistChip(onClick = { onCategory(slug) }, label = { Text(name) }, shape = CircleShape) }
            }
        }
        if (query.isBlank() && recent.isEmpty() && categories.isEmpty()) {
            MutedText("Search by item, brand, size or shop. Your recent searches show up here.")
        }
    }
}

@Composable
private fun SuggestionRow(icon: ImageVector, title: String, hint: String? = null, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().expressiveClickable(onClick = onClick).padding(vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        Icon(icon, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
            if (hint != null) MutedText(hint)
        }
        Icon(Icons.Rounded.NorthWest, null, tint = MaterialTheme.colorScheme.onSurfaceVariant, modifier = Modifier.size(18.dp))
    }
}

/**
 * One sheet for every filter. A single-choice section applies as soon as you pick (fast); price and
 * "All" wait for Show results. Reset keeps the category scope.
 */
@Composable
private fun FilterSheet(
    section: FilterSection,
    initial: SearchFilters,
    categories: List<Pair<String, String>>,
    onDismiss: () -> Unit,
    onApply: (SearchFilters) -> Unit,
) {
    var filters by remember { mutableStateOf(initial) }
    var min by remember { mutableStateOf(initial.minPrice?.toString().orEmpty()) }
    var max by remember { mutableStateOf(initial.maxPrice?.toString().orEmpty()) }
    val all = section == FilterSection.All
    fun pick(next: SearchFilters) = if (all) filters = next else onApply(next)
    fun withPrice() = filters.copy(minPrice = min.toIntOrNull(), maxPrice = max.toIntOrNull())

    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val sticky = all || section == FilterSection.Price
    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheet) {
        Column(Modifier.fillMaxWidth().navigationBarsPadding()) {
            Text(
                when (section) {
                    FilterSection.All -> "Filters"
                    FilterSection.Category -> "Category"
                    FilterSection.Price -> "Price (Rs)"
                    FilterSection.Size -> "Size"
                    FilterSection.Condition -> "Condition"
                    FilterSection.City -> "Location"
                    FilterSection.Sort -> "Sort by"
                },
                style = MaterialTheme.typography.headlineSmall,
                modifier = Modifier.padding(start = 24.dp, end = 24.dp, bottom = 8.dp),
            )
            // Scrolls on its own; the action row below stays put.
            Column(
                Modifier.weight(1f, fill = false).verticalScroll(rememberScrollState()).padding(horizontal = 24.dp).padding(top = 8.dp, bottom = 16.dp),
                verticalArrangement = Arrangement.spacedBy(28.dp),
            ) {
                if (section == FilterSection.Category || (all && categories.isNotEmpty())) {
                    FilterGroup(if (all) "Category" else null) {
                        Options(listOf<String?>(null) + categories.map { it.first }, filters.category, { it?.let { slug -> categories.first { c -> c.first == slug }.second } ?: "All categories" }) {
                            pick(filters.copy(category = it))
                        }
                    }
                }
                if (section == FilterSection.Price || all) {
                    FilterGroup(if (all) "Price (Rs)" else null) {
                        // Two-handle slider (Rs 0 to 50,000+) kept in step with the exact fields.
                        val lo = (min.toIntOrNull() ?: 0).coerceIn(0, PRICE_MAX).toFloat()
                        val hi = (max.toIntOrNull() ?: PRICE_MAX).coerceIn(0, PRICE_MAX).toFloat()
                        androidx.compose.material3.RangeSlider(
                            value = lo..maxOf(lo, hi),
                            onValueChange = { r ->
                                val a = (r.start / 500).toInt() * 500
                                val b = (r.endInclusive / 500).toInt() * 500
                                min = if (a > 0) a.toString() else ""
                                max = if (b < PRICE_MAX) b.toString() else ""
                            },
                            valueRange = 0f..PRICE_MAX.toFloat(),
                        )
                        Row {
                            MutedText(formatNpr(lo.toLong() * 100), Modifier.weight(1f))
                            MutedText(if (hi >= PRICE_MAX) "${formatNpr(PRICE_MAX * 100L)}+" else formatNpr(hi.toLong() * 100))
                        }
                        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                            OutlinedTextField(min, { min = it.filter(Char::isDigit).take(7) }, Modifier.weight(1f), label = { Text("Min") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), shape = MaterialTheme.shapes.medium)
                            OutlinedTextField(max, { max = it.filter(Char::isDigit).take(7) }, Modifier.weight(1f), label = { Text("Max") }, singleLine = true, keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number), shape = MaterialTheme.shapes.medium)
                        }
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            listOf(null to 1_000, null to 2_000, 2_000 to 5_000, 5_000 to null).forEach { (lo, hi) ->
                                val picked = min == lo?.toString().orEmpty() && max == hi?.toString().orEmpty()
                                FilterChip(
                                    selected = picked,
                                    onClick = {
                                        min = lo?.toString().orEmpty()
                                        max = hi?.toString().orEmpty()
                                    },
                                    label = { Text(priceLabel(lo, hi)) },
                                    shape = CircleShape,
                                )
                            }
                        }
                    }
                }
                if (section == FilterSection.Size || all) {
                    FilterGroup(if (all) "Size" else null) {
                        Options(SIZES, filters.size, { it }) { pick(filters.copy(size = if (filters.size == it) null else it)) }
                    }
                }
                if (section == FilterSection.Condition || all) {
                    FilterGroup(if (all) "Condition" else null) {
                        Options(CONDITIONS, filters.condition, ::humanize) { pick(filters.copy(condition = if (filters.condition == it) null else it)) }
                    }
                }
                if (section == FilterSection.City || all) {
                    FilterGroup(if (all) "Location" else null) {
                        Options(CITIES, filters.city, { it }) { pick(filters.copy(city = if (filters.city == it) null else it)) }
                    }
                }
                if (section == FilterSection.Sort || all) {
                    FilterGroup(if (all) "Sort by" else null) {
                        Options(SORTS.map { it.first }, filters.sort, { key -> SORTS.first { it.first == key }.second }) { pick(filters.copy(sort = it)) }
                    }
                }
            }
            if (sticky) {
                HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                Row(Modifier.padding(horizontal = 24.dp, vertical = 14.dp), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    PikzuButton(
                        "Reset",
                        {
                            if (all) onApply(SearchFilters(category = initial.category)) else onApply(filters.copy(minPrice = null, maxPrice = null))
                        },
                        Modifier.weight(1f),
                        style = PikzuButtonStyle.Tonal,
                    )
                    PikzuButton("Show results", { onApply(withPrice()) }, Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun FilterGroup(title: String?, content: @Composable () -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        if (title != null) Text(title, style = MaterialTheme.typography.titleMedium)
        content()
    }
}

@Composable
private fun <T> Options(options: List<T>, selected: T?, label: (T) -> String, onPick: (T) -> Unit) {
    FlowRow(horizontalArrangement = Arrangement.spacedBy(10.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
        options.forEach { option ->
            FilterChip(
                selected = option == selected,
                onClick = { onPick(option) },
                label = { Text(label(option), style = MaterialTheme.typography.labelLarge) },
                shape = CircleShape,
                modifier = Modifier.height(40.dp),
            )
        }
    }
}

/** Popular searches that start with what's typed; one tap runs that search. */
@Composable
private fun RelatedSearches(queries: List<String>, onPick: (String) -> Unit) {
    LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        items(queries, key = { it }) { q ->
            AssistChip(onClick = { onPick(q) }, label = { Text(q) }, leadingIcon = { Icon(Icons.Rounded.Search, null, Modifier.size(18.dp)) }, shape = CircleShape)
        }
    }
}

/** Shown instead of the count when the words' price/size/condition matched nothing exactly. */
@Composable
private fun RelaxedNotice() {
    Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.secondaryContainer) {
        Row(Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp), verticalAlignment = Alignment.CenterVertically) {
            Icon(Icons.Rounded.SearchOff, null, tint = MaterialTheme.colorScheme.onSecondaryContainer)
            Spacer(Modifier.width(10.dp))
            Text(
                "No exact matches. Here are the closest items.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSecondaryContainer,
            )
        }
    }
}

/**
 * Top / Shops / Videos / Hashtags: equal-width tabs that stay put. Only when the longest label
 * can't fit its share of the width (narrow phones, large text) does the row scroll instead.
 */
@Composable
private fun SearchTabs(selected: SearchTab, onSelect: (SearchTab) -> Unit) {
    val style = MaterialTheme.typography.titleSmall
    val measurer = androidx.compose.ui.text.rememberTextMeasurer()
    val density = androidx.compose.ui.platform.LocalDensity.current
    // Widest label plus 12 dp each side.
    val needed = remember(style, density) {
        with(density) { SearchTab.entries.maxOf { measurer.measure(it.label, style).size.width }.toDp() } + 24.dp
    }
    val tabs: @Composable () -> Unit = {
        SearchTab.entries.forEach { tab ->
            androidx.compose.material3.Tab(selected = tab == selected, onClick = { onSelect(tab) }) {
                Text(
                    tab.label,
                    style = style,
                    maxLines = 1,
                    softWrap = false,
                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 14.dp),
                )
            }
        }
    }
    // Edge to edge, like the web results tabs.
    androidx.compose.foundation.layout.BoxWithConstraints(Modifier.fillMaxWidth()) {
        if (maxWidth / SearchTab.entries.size >= needed) {
            androidx.compose.material3.PrimaryTabRow(
                selectedTabIndex = selected.ordinal,
                containerColor = androidx.compose.ui.graphics.Color.Transparent,
            ) { tabs() }
        } else {
            androidx.compose.material3.PrimaryScrollableTabRow(
                selectedTabIndex = selected.ordinal,
                edgePadding = 0.dp,
                minTabWidth = 0.dp,
                containerColor = androidx.compose.ui.graphics.Color.Transparent,
            ) { tabs() }
        }
    }
}

/** A shop in search: avatar, name with verified tick, @username, followers and items. */
@Composable
private fun ShopRow(shop: com.pikzu.core.network.ShopHit, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).expressiveClickable(onClick = onClick).padding(vertical = 8.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        com.pikzu.core.designsystem.Avatar(shop.displayName, size = 52.dp, imageUrl = com.pikzu.core.network.cldSized(shop.avatarUrl, 160))
        Column(Modifier.weight(1f)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Text(shop.displayName, style = MaterialTheme.typography.titleSmall, maxLines = 1)
                if (shop.verified) Icon(Icons.Rounded.Verified, "Verified", Modifier.size(16.dp), tint = MaterialTheme.colorScheme.secondary)
            }
            MutedText("@${shop.handle}")
            MutedText(listOfNotNull("${shop.followers} followers", "${shop.liveListings} items", shop.city).joinToString(" · "))
        }
        if (shop.following) MutedText("Following")
    }
}

@Composable
private fun HashtagRow(tag: com.pikzu.core.network.TrendingTag, onClick: () -> Unit) {
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).expressiveClickable(onClick = onClick).padding(vertical = 10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        Box(Modifier.size(44.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHigh), contentAlignment = Alignment.Center) {
            Text("#", style = MaterialTheme.typography.titleLarge)
        }
        Column(Modifier.weight(1f)) {
            Text("#${tag.tag}", style = MaterialTheme.typography.titleSmall)
            MutedText("${tag.count} ${if (tag.count == 1) "item" else "items"}")
        }
    }
}

/** A little longer than the page's enter motion (~300 ms). */
private const val SEARCH_FOCUS_DELAY_MS = 320L
