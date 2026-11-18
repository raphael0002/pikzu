package com.pikzu.feature.sell

import com.pikzu.core.designsystem.FormSkeleton
import com.pikzu.core.designsystem.BackButton
import android.widget.Toast
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBack
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.unit.dp
import androidx.lifecycle.ViewModel
import androidx.lifecycle.viewModelScope
import com.pikzu.core.designsystem.CropSpec
import com.pikzu.core.designsystem.ErrorText
import com.pikzu.core.designsystem.Loading
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.designsystem.PhotoPickerRow
import com.pikzu.core.designsystem.PhotoSlot
import com.pikzu.core.designsystem.PikzuButton
import com.pikzu.core.designsystem.PikzuButtonStyle
import com.pikzu.core.designsystem.PikzuCard
import com.pikzu.core.designsystem.rememberPhotoPicker
import com.pikzu.core.network.Category
import com.pikzu.core.network.ListingCard
import com.pikzu.core.network.ListingPatch
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import com.pikzu.core.network.userMessage
import java.time.Instant
import kotlinx.coroutines.launch
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.jsonPrimitive
import org.koin.compose.viewmodel.koinViewModel
import org.koin.core.parameter.parametersOf

// ---- rules (pure, unit-tested) ----------------------------------------------------------------

/** What the edit form holds; compared with the original to send only what changed. */
data class EditDraft(
    val title: String,
    val price: String,
    val description: String,
    val specs: Map<String, String>,
    val images: List<String>,
    val hashtags: List<String> = emptyList(),
    val deal: DealDraft = DealDraft(),
    val negotiable: Boolean = false,
)

/** Days until an archived listing is purged, rounded up (0 once due). */
fun daysLeft(purgeAt: String, now: Instant = Instant.now()): Int {
    val ms = Instant.parse(purgeAt).toEpochMilli() - now.toEpochMilli()
    return if (ms <= 0) 0 else ((ms + 86_399_999) / 86_400_000).toInt()
}

/** Category answers as form text: 52.0 → "52", true → "true". */
fun specValues(specs: Map<String, JsonElement>): Map<String, String> = specs.mapValues { (_, v) ->
    val p = v.jsonPrimitive
    p.doubleOrNull?.takeIf { !p.isString && it % 1.0 == 0.0 }?.toLong()?.toString() ?: p.contentOrNull.orEmpty()
}

/** The API patch: only fields that differ; specs as a whole when any answer changed. */
fun changes(before: EditDraft, after: EditDraft, fields: List<FormField> = emptyList()): ListingPatch = ListingPatch(
    title = after.title.trim().takeIf { it != before.title.trim() },
    pricePaisa = after.price.toLongOrNull()?.takeIf { after.price != before.price }?.times(100),
    description = after.description.trim().takeIf { it != before.description.trim() },
    specs = if (after.specs != before.specs) {
        specsOf(fields.ifEmpty { after.specs.keys.map { FormField.Text(it, it, false, null, false) } }, after.specs)
    } else {
        null
    },
    images = after.images.takeIf { it != before.images },
    hashtags = after.hashtags.takeIf { it != before.hashtags },
    negotiable = after.negotiable.takeIf { it != before.negotiable },
).let { patch ->
    if (after.deal == before.deal) {
        patch
    } else {
        val d = after.deal.patchFields()
        patch.copy(salePricePaisa = d["salePricePaisa"], saleEndsAt = d["saleEndsAt"])
    }
}

// ---- view model ---------------------------------------------------------------------------------

class EditListingViewModel(private val listingId: String, private val api: PikzuApi) : ViewModel() {
    var listing by mutableStateOf<ListingCard?>(null)
        private set
    var category by mutableStateOf<Category?>(null)
        private set
    var error by mutableStateOf<String?>(null)
        private set
    var busy by mutableStateOf(false)
        private set

    var title by mutableStateOf("")
    var price by mutableStateOf("")
    var description by mutableStateOf("")
    var specs by mutableStateOf(mapOf<String, String>())
    var photos by mutableStateOf<List<PhotoSlot>>(emptyList())
        private set
    var hashtags by mutableStateOf(listOf<String>())
    var deal by mutableStateOf(DealDraft())
    var negotiable by mutableStateOf(false)
    private var original: EditDraft? = null

    val fields: List<FormField> get() = category?.let(::formFields).orEmpty()

    init {
        viewModelScope.launch {
            apiCall {
                val card = api.listing(listingId)
                category = api.categories().firstOrNull { it.slug == card.categorySlug }
                title = card.title
                price = (card.pricePaisa / 100).toString()
                description = card.description
                specs = specValues(card.specs)
                photos = card.images.map { PhotoSlot(key = it, local = it, url = it) }
                hashtags = card.hashtags
                deal = card.deal.toDraft()
                negotiable = card.negotiable
                original = draft()
                listing = card
            }.onFailure { error = it.userMessage() }
        }
    }

    private fun draft() = EditDraft(title, price, description, specs, photos.mapNotNull { it.url }, hashtags, deal, negotiable)

    suspend fun searchTags(q: String) = apiCall { api.searchHashtags(q) }.getOrDefault(emptyList())

    fun addPhoto(bytes: ByteArray) {
        if (photos.size >= 8) return
        val slot = PhotoSlot(key = "photo-" + System.nanoTime(), local = bytes)
        photos = photos + slot
        viewModelScope.launch {
            val result = apiCall { api.uploadPhoto(bytes, "listing") }
            photos = photos.map { if (it.key != slot.key) it else result.fold({ url -> it.copy(url = url) }, { _ -> it.copy(failed = true) }) }
        }
    }

    fun removePhoto(slot: PhotoSlot) {
        photos = photos.filterNot { it.key == slot.key }
    }

    fun save(onDone: () -> Unit) {
        val before = original ?: return
        error = detailsProblem(title, price, "Kathmandu", fields, specs)
            ?: dealProblem(price, deal)
            ?: (if (photos.any { it.url == null && !it.failed }) "Photos are still uploading — one moment" else null)
            ?: (if (listing?.media == null && photos.none { it.url != null }) "Keep at least one photo (this listing has no video)" else null)
        if (error != null) return
        val patch = changes(before, draft(), fields)
        if (patch == ListingPatch()) return onDone()
        busy = true
        viewModelScope.launch {
            apiCall { api.updateListing(listingId, patch) }
                .onSuccess { onDone() }
                .onFailure { error = it.userMessage() }
            busy = false
        }
    }
}

// ---- screen -------------------------------------------------------------------------------------

/** Edit a listing: the same controls as selling, prefilled; only changes are sent. */
@Composable
fun EditListingScreen(
    listingId: String,
    onBack: () -> Unit,
    viewModel: EditListingViewModel = koinViewModel(key = "edit-$listingId") { parametersOf(listingId) },
) {
    val listing = viewModel.listing
    if (listing == null) {
        if (viewModel.error != null) {
            Column(Modifier.fillMaxSize().statusBarsPadding().padding(20.dp)) { ErrorText(viewModel.error) }
        } else {
            FormSkeleton()
        }
        return
    }
    val context = LocalContext.current
    val pickPhotos = rememberPhotoPicker(
        CropSpec.Listing,
        maxItems = (8 - viewModel.photos.size).coerceAtLeast(1),
        onPhoto = viewModel::addPhoto,
        onError = { Toast.makeText(context, it, Toast.LENGTH_LONG).show() },
    )
    Column(Modifier.fillMaxSize().imePadding()) {
        Row(Modifier.fillMaxWidth().statusBarsPadding().padding(start = 20.dp, end = 20.dp, top = 6.dp), verticalAlignment = Alignment.CenterVertically) {
            BackButton(onBack)
            Column {
                Text("Edit listing", style = MaterialTheme.typography.titleLarge)
                MutedText(viewModel.category?.name?.en ?: listing.categorySlug)
            }
        }
        Column(
            Modifier.weight(1f).verticalScroll(rememberScrollState()).padding(horizontal = 20.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            PikzuCard {
                Text("Basics", style = MaterialTheme.typography.titleMedium)
                OutlinedTextField(
                    viewModel.title,
                    { viewModel.title = it.take(80) },
                    Modifier.fillMaxWidth(),
                    label = { Text("Title") },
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
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
                    shape = MaterialTheme.shapes.medium,
                )
            }
            PikzuCard {
                Text("Discount", style = MaterialTheme.typography.titleMedium)
                DealFields(viewModel.price, viewModel.deal) { viewModel.deal = it }
                NegotiableRow(viewModel.negotiable) { viewModel.negotiable = it }
            }
            if (viewModel.fields.isNotEmpty()) {
                PikzuCard {
                    Text("Details", style = MaterialTheme.typography.titleMedium)
                    CategoryFields(viewModel.fields, viewModel.specs) { key, value -> viewModel.specs = viewModel.specs + (key to value) }
                }
            }
            PikzuCard {
                Text("Description", style = MaterialTheme.typography.titleMedium)
                OutlinedTextField(
                    viewModel.description,
                    { viewModel.description = it.take(1000) },
                    Modifier.fillMaxWidth(),
                    label = { Text("Describe it (optional)") },
                    minLines = 3,
                    shape = MaterialTheme.shapes.medium,
                )
            }
            PikzuCard {
                Text("Hashtags", style = MaterialTheme.typography.titleMedium)
                HashtagPicker(viewModel.hashtags, { viewModel.hashtags = it }, emptyList(), viewModel::searchTags)
            }
            PikzuCard {
                Text("Photos", style = MaterialTheme.typography.titleMedium)
                MutedText("First photo is the cover")
                PhotoPickerRow(viewModel.photos, 8, onAdd = pickPhotos, onRemove = viewModel::removePhoto, onRetry = viewModel::removePhoto)
            }
            MutedText("Text changes may need a quick review")
        }
        Surface(color = MaterialTheme.colorScheme.background, shadowElevation = 6.dp) {
            Column(Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp, vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                ErrorText(viewModel.error)
                PikzuButton("Save changes", { viewModel.save(onBack) }, style = PikzuButtonStyle.Marigold, loading = viewModel.busy)
            }
        }
    }
}
