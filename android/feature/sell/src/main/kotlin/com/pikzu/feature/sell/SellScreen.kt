package com.pikzu.feature.sell

import com.pikzu.core.designsystem.DropdownField
import com.pikzu.core.designsystem.FormSkeleton
import com.pikzu.core.designsystem.expressiveClickable
import androidx.compose.ui.graphics.Color
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.IntrinsicSize
import com.pikzu.core.designsystem.BackButton
import android.Manifest
import android.app.Application
import android.net.Uri
import androidx.activity.compose.BackHandler
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material.icons.automirrored.rounded.ArrowForward
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.Delete
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.MyLocation
import androidx.compose.material.icons.rounded.PhotoLibrary
import androidx.compose.material.icons.rounded.Verified
import androidx.compose.material.icons.rounded.Videocam
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.AndroidViewModel
import androidx.lifecycle.viewModelScope
import androidx.work.WorkInfo
import com.pikzu.core.designsystem.Avatar
import com.pikzu.core.designsystem.CropSpec
import com.pikzu.core.designsystem.EmptyState
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PhotoPickerRow
import com.pikzu.core.designsystem.PhotoSlot
import com.pikzu.core.designsystem.Pikzu
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.PikzuTokens
import com.pikzu.core.designsystem.ScreenColumn
import com.pikzu.core.designsystem.categoryIcon
import com.pikzu.core.designsystem.prismGlow
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.maps.GeoPoint
import com.pikzu.core.maps.PikzuMap
import com.pikzu.core.maps.hasCoarseLocation
import com.pikzu.core.maps.inNepal
import com.pikzu.core.maps.requestCoarseLocation
import com.pikzu.core.media.ClipPreview
import com.pikzu.core.media.ClipRecorder
import com.pikzu.core.media.ClipUploads
import com.pikzu.core.media.compressClip
import com.pikzu.core.network.Category
import com.pikzu.core.network.Consignor
import com.pikzu.core.network.GeoArea
import com.pikzu.core.network.NewListing
import com.pikzu.core.network.NewSeller
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.UploadSession
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.needsSignIn
import com.pikzu.core.network.userMessage
import java.io.File
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import org.koin.compose.viewmodel.koinViewModel

/**
 * Sell flow: seller profile (once) → 1 category → 2 details form → 3 video and photos → submitted.
 * The draft lives in the view model, so going back and forth between steps keeps every answer.
 */
sealed interface SellStep {
    data object Loading : SellStep
    data object NeedsSignIn : SellStep
    data object BecomeSeller : SellStep
    data object PickCategory : SellStep
    data object Details : SellStep
    data object Media : SellStep
    data class Record(val upload: UploadSession) : SellStep
    data class Submitted(val clipAssetId: String?) : SellStep
}

private const val MAX_PHOTOS = 8

/** A video attached to the draft: the upload asset plus the local file for the preview. */
data class DraftClip(val assetId: String, val file: File, val fromCamera: Boolean)

class SellViewModel(private val app: Application, private val api: PikzuApi) : AndroidViewModel(app) {
    var step by mutableStateOf<SellStep>(SellStep.Loading)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf(false)
        private set
    var categories by mutableStateOf<List<Category>>(emptyList())
        private set
    var consignors by mutableStateOf<List<Consignor>>(emptyList())
        private set

    // ---- the draft
    var category by mutableStateOf<Category?>(null)
        private set
    var title by mutableStateOf("")
    var price by mutableStateOf("")
    var deal by mutableStateOf(DealDraft())

    /** Handle ideas for shop setup (null when offline). */
    suspend fun handleIdeas(name: String, city: String, handle: String): com.pikzu.core.network.HandleSuggestions? =
        apiCall { api.handleSuggestions(name, city, handle) }.getOrNull()
    /** "Open to offers": buyers can make offers. */
    var negotiable by mutableStateOf(false)
    var description by mutableStateOf("")
    var city by mutableStateOf("Kathmandu")
    var specs by mutableStateOf(mapOf<String, String>())

    /** A scanned ISBN: fill the book's title and author (and the listing title) where still blank. */
    fun onScanned(key: String, code: String) {
        if (key != "isbn") return
        viewModelScope.launch {
            apiCall { api.bookByIsbn(code) }.onSuccess { book ->
                val fill = buildMap {
                    book.title?.takeIf { specs["title"].isNullOrBlank() }?.let { put("title", it) }
                    book.author?.takeIf { specs["author"].isNullOrBlank() }?.let { put("author", it) }
                }
                specs = specs + fill
                if (title.isBlank() && book.title != null) title = listOfNotNull(book.title, book.author?.let { "by $it" }).joinToString(" ").take(80)
            }
        }
    }
    var owner by mutableStateOf<Consignor?>(null)
    var pickup by mutableStateOf<GeoPoint?>(null)
    var clip by mutableStateOf<DraftClip?>(null)
        private set
    var preparingClip by mutableStateOf(false)
        private set
    var photos by mutableStateOf<List<PhotoSlot>>(emptyList())
        private set

    val fields: List<FormField> get() = category?.let(::formFields).orEmpty()

    init {
        start()
        viewModelScope.launch { apiCall { api.consignors() }.onSuccess { consignors = it } }
    }

    fun start() {
        step = SellStep.Loading
        error = null
        viewModelScope.launch {
            apiCall { api.me() }
                .onSuccess { me -> if (me.seller == null) step = SellStep.BecomeSeller else loadCategories() }
                .onFailure { if (it.needsSignIn()) step = SellStep.NeedsSignIn else error = it.userMessage() }
        }
    }

    private suspend fun loadCategories() {
        apiCall { api.categories() }
            .onSuccess {
                categories = it
                step = SellStep.PickCategory
            }
            .onFailure { error = it.userMessage() }
    }

    fun becomeSeller(handle: String, displayName: String, city: String) = act {
        api.becomeSeller(NewSeller(handle.trim().lowercase(), displayName.trim(), "individual", city.trim()))
        loadCategories()
    }

    /** Step 1 → 2. A different category clears answers that belonged to the old one. */
    fun pick(next: Category) {
        if (category?.slug != next.slug) specs = emptyMap()
        category = next
        error = null
        step = SellStep.Details
    }

    /** Step 2 → 3, only with complete details. */
    fun continueToMedia() {
        error = detailsProblem(title, price, city, fields, specs) ?: dealProblem(price, deal)
        if (error == null) step = SellStep.Media
    }

    fun back() {
        error = null
        step = when (step) {
            SellStep.Details -> SellStep.PickCategory
            SellStep.Media -> SellStep.Details
            is SellStep.Record -> SellStep.Media
            else -> step
        }
    }

    suspend fun hashtagSuggestions(title: String, category: String): List<String> =
        apiCall { api.suggestHashtags(title, category) }.getOrDefault(emptyList())

    var hashtags by mutableStateOf(listOf<String>())

    suspend fun searchTags(q: String) = apiCall { api.searchHashtags(q) }.getOrDefault(emptyList())

    // ---- video

    /** The upload session is created first so its proof code can be shown while recording. */
    fun openCamera() = act { step = SellStep.Record(api.createUpload("listing_clip")) }

    fun recorded(upload: UploadSession, file: File) {
        step = SellStep.Media
        attach(upload, file, fromCamera = true)
    }

    /** A video from the gallery: copied, made light for mobile data, uploaded in the background. */
    fun pickVideo(uri: Uri) {
        viewModelScope.launch {
            val file = withContext(Dispatchers.IO) {
                File(app.cacheDir, "clips/pick-${System.currentTimeMillis()}.mp4").apply {
                    parentFile?.mkdirs()
                    app.contentResolver.openInputStream(uri)?.use { input -> outputStream().use { input.copyTo(it) } }
                }
            }
            if (file.length() == 0L) {
                error = "Couldn't open that video. Try another one."
                return@launch
            }
            if (file.length() > 250L * 1024 * 1024) {
                file.delete()
                error = "That video is over 250 MB. Pick a shorter one."
                return@launch
            }
            // Gallery videos are hashed first so a clip already on Pikzu is refused before uploading.
            val sha = withContext(Dispatchers.IO) { sha256Hex(file) }
            apiCall { api.createUpload("listing_clip", sha) }
                .onSuccess { attach(it, file, fromCamera = false) }
                .onFailure { error = it.userMessage() }
        }
    }

    private fun attach(upload: UploadSession, file: File, fromCamera: Boolean) {
        preparingClip = true
        viewModelScope.launch {
            val ready = runCatching { compressClip(app, file) }.getOrElse { file } // Upload the original if re-encoding fails.
            ClipUploads.enqueue(app, upload.assetId, ready)
            clip = DraftClip(upload.assetId, ready, fromCamera)
            preparingClip = false
        }
    }

    fun removeClip() {
        clip = null
    }

    // ---- photos

    /** A cropped 4:5 JPEG from the picker; uploads straight away. */
    fun addPhoto(bytes: ByteArray) {
        if (photos.size >= MAX_PHOTOS) return
        val slot = PhotoSlot(key = "photo-" + System.nanoTime(), local = bytes)
        photos = photos + slot
        upload(slot)
    }

    fun removePhoto(slot: PhotoSlot) {
        photos = photos.filterNot { it.key == slot.key }
    }

    fun retryPhoto(slot: PhotoSlot) {
        photos = photos.map { if (it.key == slot.key) it.copy(failed = false) else it }
        upload(slot)
    }

    private fun upload(slot: PhotoSlot) {
        viewModelScope.launch {
            val result = apiCall { api.uploadPhoto(slot.local as ByteArray, "listing") }
            photos = photos.map {
                if (it.key != slot.key) it else result.fold({ url -> it.copy(url = url, failed = false) }, { _ -> it.copy(failed = true) })
            }
        }
    }

    // ---- submit

    fun submit() {
        val category = category ?: return
        error = detailsProblem(title, price, city, fields, specs) ?: dealProblem(price, deal) ?: mediaProblem(clip?.assetId, photos)
        if (error != null) return
        act {
            api.createListing(
                NewListing(
                    categorySlug = category.slug,
                    title = title.trim(),
                    description = description.trim(),
                    pricePaisa = price.toLong() * 100,
                    specs = specsOf(fields, specs),
                    mediaAssetId = clip?.assetId,
                    city = city.trim(),
                    consignorId = owner?.id,
                    consignorShareBps = owner?.defaultShareBps,
                    location = pickup?.let { GeoArea(it.lat, it.lng) },
                    images = photos.mapNotNull { it.url },
                    hashtags = hashtags,
                    salePricePaisa = deal.sale.toLongOrNull()?.times(100),
                    negotiable = negotiable,
                    saleEndsAt = deal.endsAt?.takeIf { deal.sale.isNotEmpty() },
                ),
            )
            step = SellStep.Submitted(clip?.assetId)
        }
    }

    private fun act(block: suspend () -> Unit) {
        busy = true
        error = null
        viewModelScope.launch {
            apiCall { block() }.onFailure { error = it.userMessage() }
            busy = false
        }
    }
}

@Composable
fun SellScreen(onSignIn: () -> Unit, onDone: () -> Unit, onBack: () -> Unit = {}, viewModel: SellViewModel = koinViewModel()) {
    val step = viewModel.step
    BackHandler(enabled = step == SellStep.Details || step == SellStep.Media) { viewModel.back() }
    when (step) {
        SellStep.Loading -> if (viewModel.error == null) {
            FormSkeleton()
        } else {
            ScreenColumn(Modifier.statusBarsPadding()) {
                ErrorText(viewModel.error)
                PikzuButton("Try again", viewModel::start)
            }
        }
        SellStep.NeedsSignIn -> ScreenColumn(Modifier.statusBarsPadding()) {
            BackRow(onBack)
            EmptyState(
                Icons.Rounded.Videocam,
                "Sell in minutes",
                "Add a short video or a few photos, set your price, and buyers pay safely through Pikzu. You keep 100% of your price.",
                action = "Sign in to start",
                onAction = onSignIn,
            )
        }
        SellStep.BecomeSeller -> BecomeSeller(viewModel, onBack)
        is SellStep.Record -> {
            val category = viewModel.category
            ClipRecorder(
                proofCode = step.upload.proofCode,
                // English with the Nepali line under it (plan: prompts in both languages).
                prompts = category?.videoPrompts?.map { p -> listOf(p.en, p.ne).filter(String::isNotBlank).joinToString(PROMPT_LINE_BREAK) }.orEmpty(),
                minSec = category?.minVideoSec ?: 8,
                maxSec = category?.maxVideoSec ?: 20,
                onRecorded = { viewModel.recorded(step.upload, it) },
                onCancel = viewModel::back,
            )
        }
        is SellStep.Submitted -> Submitted(step.clipAssetId, onDone)
        else -> AnimatedContent(
            step,
            transitionSpec = {
                val forward = targetState.order() > initialState.order()
                (slideInHorizontally { if (forward) it / 4 else -it / 4 } + fadeIn()) togetherWith
                    (slideOutHorizontally { if (forward) -it / 4 else it / 4 } + fadeOut())
            },
            label = "sellStep",
        ) { s ->
            when (s) {
                SellStep.PickCategory -> PickCategory(viewModel, onBack)
                SellStep.Details -> Details(viewModel)
                SellStep.Media -> Media(viewModel)
                else -> Unit
            }
        }
    }
}

private fun SellStep.order() = when (this) {
    SellStep.PickCategory -> 1
    SellStep.Details -> 2
    SellStep.Media -> 3
    else -> 0
}

@Composable
private fun BackRow(onBack: () -> Unit) {
    BackButton(onBack)
}

/** Back arrow, the step's title and a 3-step progress bar. */
@Composable
private fun StepHeader(step: Int, title: String, subtitle: String, onBack: () -> Unit) {
    Column(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 20.dp, end = 20.dp, top = 6.dp)) {
        Row(verticalAlignment = Alignment.CenterVertically) {
            BackRow(onBack)
            Text("Step $step of 3", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        val progress by animateFloatAsState(step / 3f, label = "stepProgress")
        LinearProgressIndicator(progress = { progress }, Modifier.fillMaxWidth().padding(top = 10.dp).height(6.dp).clip(CircleShape))
        Column(Modifier.padding(top = 16.dp, bottom = 4.dp)) {
            Text(title, style = MaterialTheme.typography.headlineSmall)
            MutedText(subtitle)
        }
    }
}

/** A scrolling form body with its main button pinned above the navigation bar. */
@Composable
private fun StepScaffold(
    header: @Composable () -> Unit,
    primary: String,
    onPrimary: () -> Unit,
    busy: Boolean = false,
    error: String? = null,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(Modifier.fillMaxSize().imePadding()) {
        header()
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
            content = content,
        )
        Surface(color = MaterialTheme.colorScheme.background, shadowElevation = 6.dp) {
            Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ErrorText(error)
                PikzuButton(primary, onPrimary, style = PikzuButtonStyle.Marigold, loading = busy)
            }
        }
    }
}

@Composable
private fun SectionTitle(text: String, hint: String? = null) {
    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
        Text(text, style = MaterialTheme.typography.titleMedium)
        if (hint != null) MutedText(hint)
    }
}

// ---- step 1: category ---------------------------------------------------------------------

private val TINTS = listOf(PikzuTokens.PrismPink, PikzuTokens.PrismSky, PikzuTokens.Accent, PikzuTokens.PrismLilac)

@Composable
private fun PickCategory(viewModel: SellViewModel, onBack: () -> Unit) {
    Column(Modifier.fillMaxSize()) {
        StepHeader(1, "What are you selling?", "Pick a category. It decides which details buyers see.", onBack)
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp).navigationBarsPadding(),
            verticalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            ErrorText(viewModel.error)
            // Two per row: big, tappable tiles.
            viewModel.categories.chunked(2).forEachIndexed { row, pair ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    pair.forEachIndexed { col, category ->
                        CategoryChoice(
                            category,
                            row * 2 + col,
                            selected = viewModel.category?.slug == category.slug,
                            modifier = Modifier.weight(1f).fillMaxHeight(),
                        ) { viewModel.pick(category) }
                    }
                    if (pair.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
    }
}

@Composable
private fun CategoryChoice(category: Category, index: Int, selected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val tint = TINTS[index % TINTS.size]
    Box(
        modifier
            .aspectRatio(1f)
            .clip(MaterialTheme.shapes.extraLarge)
            .background(if (selected) tint.copy(alpha = 0.45f) else MaterialTheme.colorScheme.surfaceContainerLowest)
            .border(2.dp, if (selected) tint else Color.Transparent, MaterialTheme.shapes.extraLarge)
            .expressiveClickable(onClick = onClick)
            .padding(16.dp),
    ) {
        // The whole shape sits in the corner with the icon dead centre.
        Box(
            Modifier.align(Alignment.BottomEnd).size(76.dp).clip(MaterialShapes.Cookie9Sided.toShape()).background(tint),
            contentAlignment = Alignment.Center,
        ) {
            Icon(categoryIcon(category.slug), null, Modifier.size(40.dp), tint = PikzuTokens.Ink)
        }
        Text(
            category.name.en,
            style = MaterialTheme.typography.titleMedium,
            maxLines = 2,
            overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
            modifier = Modifier.align(Alignment.TopStart).fillMaxWidth(0.85f),
        )
        if (selected) Icon(Icons.Rounded.CheckCircle, null, Modifier.align(Alignment.TopEnd).size(22.dp), tint = Pikzu.colors.protectedMoney)
    }
}

// ---- step 2: details ----------------------------------------------------------------------

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun Details(viewModel: SellViewModel) {
    val category = viewModel.category ?: return
    var tagIdeas by remember { mutableStateOf(listOf<String>()) }
    LaunchedEffect(viewModel.title) {
        if (viewModel.title.trim().length < 3) return@LaunchedEffect
        delay(400)
        tagIdeas = viewModel.hashtagSuggestions(viewModel.title.trim(), category.slug)
    }
    val context = LocalContext.current
    var locating by remember { mutableStateOf(false) }
    fun locate() {
        locating = true
        requestCoarseLocation(context) {
            viewModel.pickup = it?.takeIf(::inNepal)
            locating = false
        }
    }
    val permission = rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { if (it) locate() }

    StepScaffold(
        header = { StepHeader(2, "Item details", category.name.en, viewModel::back) },
        primary = "Continue to video & photos",
        onPrimary = viewModel::continueToMedia,
        error = viewModel.error,
    ) {
        PikzuCard {
            SectionTitle("Basics")
            OutlinedTextField(
                viewModel.title,
                { viewModel.title = it.take(80) },
                Modifier.fillMaxWidth(),
                label = { Text("Title") },
                placeholder = { Text("e.g. Levi's denim jacket, size M") },
                supportingText = { Text("${viewModel.title.length}/80") },
                singleLine = true,
                shape = MaterialTheme.shapes.medium,
            )
            OutlinedTextField(
                viewModel.price,
                { viewModel.price = it.filter(Char::isDigit).take(9) },
                Modifier.fillMaxWidth(),
                label = { Text("Price") },
                prefix = { Text("Rs ") },
                supportingText = { Text("You keep 100%") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                shape = MaterialTheme.shapes.medium,
            )
        }

        val fields = viewModel.fields
        if (fields.isNotEmpty()) {
            PikzuCard {
                SectionTitle("${category.name.en} details")
                CategoryFields(fields, viewModel.specs, onScanned = viewModel::onScanned) { key, value -> viewModel.specs = viewModel.specs + (key to value) }
            }
        }

        PikzuCard {
            SectionTitle("Description")
            OutlinedTextField(
                viewModel.description,
                { viewModel.description = it.take(1000) },
                Modifier.fillMaxWidth(),
                label = { Text("Describe it (optional)") },
                placeholder = { Text("Condition, flaws, what's included…") },
                supportingText = { Text("${viewModel.description.length}/1000") },
                minLines = 3,
                shape = MaterialTheme.shapes.medium,
            )
        }

        PikzuCard {
            SectionTitle("Discount", "Optional")
            DealFields(viewModel.price, viewModel.deal) { viewModel.deal = it }
            NegotiableRow(viewModel.negotiable) { viewModel.negotiable = it }
        }

        PikzuCard {
            SectionTitle("Hashtags", "Help buyers find it")
            HashtagPicker(viewModel.hashtags, { viewModel.hashtags = it }, tagIdeas, viewModel::searchTags)
        }

        PikzuCard {
            SectionTitle("Location", "Buyers see an area, never your address")
            PlacePicker(viewModel.city, { viewModel.city = it })
            val spot = viewModel.pickup
            if (spot != null) {
                PikzuMap(spot, 13.5, Modifier.fillMaxWidth().height(150.dp).clip(MaterialTheme.shapes.medium), area = spot, interactive = false)
            }
            PikzuButton(
                if (spot == null) "Set pickup area from my location" else "Update pickup area",
                { if (hasCoarseLocation(context)) locate() else permission.launch(Manifest.permission.ACCESS_COARSE_LOCATION) },
                style = PikzuButtonStyle.Tonal,
                icon = Icons.Rounded.MyLocation,
                loading = locating,
            )
        }

        if (viewModel.consignors.isNotEmpty()) {
            PikzuCard {
                SectionTitle("Whose item is this?")
                DropdownField(
                    "Owner",
                    viewModel.owner?.let { "${it.name} · keeps ${it.defaultShareBps / 100}%" } ?: "Shop stock",
                    listOf("" to "Shop stock") + viewModel.consignors.map { it.id to "${it.name} · keeps ${it.defaultShareBps / 100}%" },
                ) { id -> viewModel.owner = viewModel.consignors.firstOrNull { it.id == id } }
            }
        }
        Spacer(Modifier.height(8.dp))
    }
}

// ---- step 3: video and photos -------------------------------------------------------------

@Composable
private fun Media(viewModel: SellViewModel) {
    val context = LocalContext.current
    val category = viewModel.category ?: return
    val pickVideo = rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { it?.let(viewModel::pickVideo) }
    val pickPhotos = rememberPhotoPicker(
        CropSpec.Listing,
        maxItems = (MAX_PHOTOS - viewModel.photos.size).coerceAtLeast(1),
        onPhoto = viewModel::addPhoto,
        onError = { com.pikzu.core.designsystem.Toasts.error(it) },
    )
    StepScaffold(
        header = { StepHeader(3, "Video & photos", "A video sells best. Photos alone work too.", viewModel::back) },
        primary = "Submit for review",
        onPrimary = viewModel::submit,
        busy = viewModel.busy,
        error = viewModel.error,
    ) {
        PikzuCard {
            SectionTitle("Video", "Upright, up to ${category.maxVideoSec} s")
            val clip = viewModel.clip
            when {
                viewModel.preparingClip -> Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    LoadingIndicator(Modifier.size(36.dp))
                    MutedText("Preparing your video…")
                }
                clip != null -> Row(horizontalArrangement = Arrangement.spacedBy(14.dp), verticalAlignment = Alignment.Top) {
                    Box(Modifier.width(108.dp).aspectRatio(9f / 16f).clip(MaterialTheme.shapes.medium).background(MaterialTheme.colorScheme.surfaceContainerHigh)) {
                        ClipPreview(clip.file, Modifier.fillMaxSize(), muted = true)
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        UploadStatus(clip.assetId)
                        PikzuButton("Record again", viewModel::openCamera, style = PikzuButtonStyle.Tonal, icon = Icons.Rounded.Videocam, loading = viewModel.busy)
                        PikzuButton("Remove video", viewModel::removeClip, style = PikzuButtonStyle.Tonal, icon = Icons.Rounded.Delete)
                    }
                }
                else -> Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    PikzuButton("Record with camera", viewModel::openCamera, icon = Icons.Rounded.Videocam, loading = viewModel.busy)
                    PikzuButton(
                        "Choose from gallery",
                        { pickVideo.launch(PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.VideoOnly)) },
                        style = PikzuButtonStyle.Tonal,
                        icon = Icons.Rounded.PhotoLibrary,
                    )
                }
            }
        }
        PikzuCard {
            SectionTitle("Photos", "Up to $MAX_PHOTOS · first is the cover")
            PhotoPickerRow(viewModel.photos, MAX_PHOTOS, onAdd = pickPhotos, onRemove = viewModel::removePhoto, onRetry = viewModel::retryPhoto)
        }
        HorizontalDivider()
        Summary(viewModel)
    }
}

/** What will be submitted, so nothing is a surprise. */
@Composable
private fun Summary(viewModel: SellViewModel) {
    Column(verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Text("Summary", style = MaterialTheme.typography.titleSmall)
        MutedText(listOf(viewModel.title.trim(), "Rs ${viewModel.price}", viewModel.city.trim()).filter { it.isNotBlank() }.joinToString(" · "))
        MutedText(
            listOfNotNull(
                if (viewModel.clip != null) "1 video" else null,
                viewModel.photos.count { it.url != null }.takeIf { it > 0 }?.let { "$it photo${if (it == 1) "" else "s"}" },
            ).ifEmpty { listOf("No video or photos yet") }.joinToString(" · "),
        )
    }
}

// ---- seller setup and done ----------------------------------------------------------------

@Composable
private fun BecomeSeller(viewModel: SellViewModel, onBack: () -> Unit) {
    var handle by remember { mutableStateOf("") }
    var name by remember { mutableStateOf("") }
    var city by remember { mutableStateOf("Kathmandu") }
    // The handle follows the shop name until the seller edits it themselves.
    var handleEdited by remember { mutableStateOf(false) }
    var ideas by remember { mutableStateOf(com.pikzu.core.network.HandleSuggestions()) }
    androidx.compose.runtime.LaunchedEffect(name, city, handle) {
        if (name.isBlank()) return@LaunchedEffect
        kotlinx.coroutines.delay(300)
        viewModel.handleIdeas(name, city, handle)?.let { got ->
            ideas = got
            if (!handleEdited && got.suggestions.isNotEmpty() && handle != got.suggestions.first()) handle = got.suggestions.first()
        }
    }
    val handleOk = Regex("^[a-zA-Z0-9_]{3,24}$").matches(handle.trim()) && ideas.available != false
    ScreenColumn(Modifier.statusBarsPadding()) {
        BackRow(onBack)
        Box(Modifier.fillMaxWidth().clip(MaterialTheme.shapes.extraLarge).background(MaterialTheme.colorScheme.surfaceContainerLowest).prismGlow(0.6f).padding(24.dp)) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Avatar(name.ifBlank { handle.ifBlank { "Your shop" } }, size = 64.dp, ring = true)
                Text("Set up your shop", style = MaterialTheme.typography.headlineMedium)
                MutedText("Shown on your listings")
            }
        }
        OutlinedTextField(name, { name = it.take(60) }, Modifier.fillMaxWidth(), label = { Text("Shop name") }, singleLine = true, shape = MaterialTheme.shapes.medium)
        PlacePicker(city, { city = it })
        OutlinedTextField(
            handle,
            {
                handle = it.take(24).lowercase().filter { c -> c.isLetterOrDigit() || c == '_' }
                handleEdited = true
            },
            Modifier.fillMaxWidth(),
            label = { Text("Username") },
            prefix = { Text("@") },
            supportingText = {
                Text(
                    when {
                        handle.isBlank() -> "Your shop's unique username. We suggest one from its name."
                        ideas.available == false -> "@$handle is taken. Pick a suggestion below."
                        else -> "pikzu.com/@${handle.trim().lowercase()} · buyers can search it"
                    },
                )
            },
            isError = handle.isNotBlank() && !handleOk,
            singleLine = true,
            shape = MaterialTheme.shapes.medium,
        )
        if (ideas.suggestions.isNotEmpty()) {
            androidx.compose.foundation.layout.FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ideas.suggestions.forEach { idea ->
                    androidx.compose.material3.FilterChip(
                        selected = idea == handle,
                        onClick = {
                            handle = idea
                            handleEdited = true
                        },
                        label = { Text("@$idea") },
                    )
                }
            }
        }
        ErrorText(viewModel.error)
        PikzuButton(
            "Create my shop",
            onClick = { viewModel.becomeSeller(handle, name, city) },
            enabled = handleOk && name.trim().length >= 2 && city.isNotBlank(),
            loading = viewModel.busy,
        )
    }
}

@Composable
private fun UploadStatus(assetId: String) {
    val context = LocalContext.current
    val state by remember(assetId) { ClipUploads.state(context, assetId) }.collectAsState(initial = null)
    val (text, color) = when (state) {
        WorkInfo.State.SUCCEEDED -> "Video uploaded" to Pikzu.colors.protectedMoney
        WorkInfo.State.FAILED -> "Upload failed. Record or pick the video again." to Pikzu.colors.danger
        WorkInfo.State.ENQUEUED -> "Waiting for a connection…" to Pikzu.colors.progress
        else -> "Uploading in the background…" to Pikzu.colors.progress
    }
    Row(
        Modifier.fillMaxWidth().clip(MaterialTheme.shapes.medium).background(color.copy(alpha = 0.1f)).padding(10.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        when (state) {
            WorkInfo.State.SUCCEEDED -> Icon(Icons.Rounded.CheckCircle, null, tint = color)
            WorkInfo.State.FAILED -> Icon(Icons.Rounded.ErrorOutline, null, tint = color)
            else -> LoadingIndicator(Modifier.size(24.dp), color = color)
        }
        Text(text, color = color, style = MaterialTheme.typography.labelLarge)
    }
}

@Composable
private fun Submitted(clipAssetId: String?, onDone: () -> Unit) {
    ScreenColumn(Modifier.statusBarsPadding()) {
        EmptyState(
            Icons.Rounded.Verified,
            "Submitted for review",
            if (clipAssetId != null) {
                "Your listing goes live once the video is processed and reviewed, usually within a few hours. We'll notify you."
            } else {
                "Your listing goes live once it's reviewed, usually within a few hours. We'll notify you."
            },
        )
        if (clipAssetId != null) UploadStatus(clipAssetId)
        PikzuButton("Done", onDone)
    }
}

/** Lowercase hex SHA-256 of [file], streamed (clips can be tens of MB). */
internal fun sha256Hex(file: File): String {
    val digest = java.security.MessageDigest.getInstance("SHA-256")
    file.inputStream().use { input ->
        val buffer = ByteArray(1 shl 16)
        while (true) {
            val n = input.read(buffer)
            if (n < 0) break
            digest.update(buffer, 0, n)
        }
    }
    return digest.digest().joinToString("") { "%02x".format(it) }
}


/** Separates the English and Nepali lines of a recorder prompt. */
private val PROMPT_LINE_BREAK = Char(10).toString()
