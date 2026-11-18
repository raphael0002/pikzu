package com.pikzu.feature.sell

import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.DropdownMenu
import androidx.compose.material3.DropdownMenuItem
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExposedDropdownMenuAnchorType
import androidx.compose.material3.ExposedDropdownMenuBox
import androidx.compose.material3.ExposedDropdownMenuDefaults
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import com.pikzu.core.designsystem.PhotoSlot
import com.pikzu.core.network.Category
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonObject
import kotlinx.serialization.json.JsonPrimitive
import kotlinx.serialization.json.contentOrNull
import kotlinx.serialization.json.doubleOrNull
import kotlinx.serialization.json.intOrNull
import kotlinx.serialization.json.jsonArray
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive

/** One input of a category's server-driven form (plan: categories are data, not code). */
sealed interface FormField {
    val key: String
    val title: String
    val required: Boolean

    data class Choice(override val key: String, override val title: String, override val required: Boolean, val options: List<String>) : FormField
    data class Text(
        override val key: String,
        override val title: String,
        override val required: Boolean,
        val maxLength: Int?,
        val multiline: Boolean,
        /** Offer "Scan" (e.g. a book's ISBN barcode). */
        val barcode: Boolean = false,
    ) : FormField
    data class Number(override val key: String, override val title: String, override val required: Boolean, val min: Double?, val max: Double?) : FormField
}

/** Fields in the category's uiSchema order; unknown property types are skipped (the server still validates). */
fun formFields(category: Category): List<FormField> {
    val properties = category.jsonSchema["properties"]?.jsonObject ?: return emptyList()
    val required = category.jsonSchema["required"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }.orEmpty().toSet()
    val order = category.uiSchema["order"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull } ?: properties.keys.toList()
    val widgets = category.uiSchema["widgets"]?.jsonObject
    return order.mapNotNull { key ->
        val prop = properties[key]?.jsonObject ?: return@mapNotNull null
        val title = prop.string("title") ?: key
        val enum = prop["enum"]?.jsonArray?.mapNotNull { it.jsonPrimitive.contentOrNull }
        when {
            enum != null -> FormField.Choice(key, title, key in required, enum)
            prop.string("type") == "number" || prop.string("type") == "integer" ->
                FormField.Number(key, title, key in required, prop.number("minimum"), prop.number("maximum"))
            prop.string("type") == "string" ->
                FormField.Text(
                    key,
                    title,
                    key in required,
                    prop["maxLength"]?.jsonPrimitive?.intOrNull,
                    multiline = widgets?.string(key) == "textarea",
                    barcode = widgets?.string(key) == "barcode",
                )
            else -> null
        }
    }
}

/** The first problem with [values], or null when they satisfy the fields. */
fun validate(fields: List<FormField>, values: Map<String, String>): String? {
    for (field in fields) {
        val value = values[field.key]?.trim().orEmpty()
        if (value.isEmpty()) {
            if (field.required) return "${field.title} is required"
            continue
        }
        when (field) {
            is FormField.Number -> {
                val n = value.toDoubleOrNull() ?: return "${field.title} must be a number"
                if (field.min != null && n < field.min) return "${field.title} must be at least ${field.min.clean()}"
                if (field.max != null && n > field.max) return "${field.title} must be at most ${field.max.clean()}"
            }
            is FormField.Text -> if (field.maxLength != null && value.length > field.maxLength) return "${field.title} is too long"
            is FormField.Choice -> if (value !in field.options) return "Pick a ${field.title.lowercase()}"
        }
    }
    return null
}

/** Specs JSON for the API: numbers as numbers, blanks left out. */
fun specsOf(fields: List<FormField>, values: Map<String, String>): Map<String, JsonElement> = buildMap {
    for (field in fields) {
        val value = values[field.key]?.trim().orEmpty()
        if (value.isEmpty()) continue
        put(field.key, if (field is FormField.Number) JsonPrimitive(value.toDouble()) else JsonPrimitive(value))
    }
}

/** Option values like "new_with_tags" read as "New with tags". */
fun humanize(option: String): String = option.replace('_', ' ').replaceFirstChar { it.uppercase() }

enum class ChoiceWidget { Segmented, Dropdown }

/** A few short options fit side by side (sizes S–L); anything longer opens as a dropdown. */
fun choiceWidget(options: List<String>): ChoiceWidget =
    if (options.size <= 4 && options.all { humanize(it).length <= 6 }) ChoiceWidget.Segmented else ChoiceWidget.Dropdown

/** Unit shown after a number field, from its key: chestCm → cm, storageGb → GB. */
fun unitOf(key: String): String? = when {
    key.endsWith("Cm") -> "cm"
    key.endsWith("Mm") -> "mm"
    key.endsWith("Kg") -> "kg"
    key.endsWith("Gb") -> "GB"
    key.endsWith("Mah") -> "mAh"
    key.endsWith("Inch") || key.endsWith("Inches") -> "in"
    else -> null
}

/** First problem with the item details, in the order the form shows them. */
fun detailsProblem(title: String, priceRupees: String, city: String, fields: List<FormField>, specs: Map<String, String>): String? = when {
    title.trim().length < 3 -> "Give your item a title (3+ characters)"
    (priceRupees.toLongOrNull() ?: 0) < 1 -> "Enter a price in rupees"
    city.trim().length < 2 -> "Choose your city"
    else -> validate(fields, specs)
}

/** A listing needs a video or at least one photo, and photos must have finished uploading. */
fun mediaProblem(clipAssetId: String?, photos: List<PhotoSlot>): String? = when {
    photos.any { it.url == null && !it.failed } -> "Photos are still uploading — one moment"
    clipAssetId == null && photos.none { it.url != null } -> "Add a video or at least one photo"
    else -> null
}

/** Cities sellers pick most; any other city can be typed. */
/** Every city and district in Nepal (see NEPAL_PROVINCES). */
val CITIES = com.pikzu.core.designsystem.NEPAL_PLACES

/**
 * Where the shop or item is: pick the province first, then one of its cities or districts
 * from a dropdown (cities listed first). Changing province clears a city from another one.
 */
@Composable
fun PlacePicker(city: String, onCity: (String) -> Unit, modifier: Modifier = Modifier) {
    var province by remember { mutableStateOf(com.pikzu.core.designsystem.provinceOf(city) ?: "Bagmati") }
    Column(modifier, verticalArrangement = Arrangement.spacedBy(12.dp)) {
        DropdownField(
            "Province",
            "$province Province",
            com.pikzu.core.designsystem.NEPAL_PROVINCES.map { it.name to "${it.name} Province" },
        ) { picked ->
            if (picked != province) {
                province = picked
                // A city from another province no longer fits: start the city over.
                if (com.pikzu.core.designsystem.provinceOf(city) != picked) onCity("")
            }
        }
        DropdownField(
            "City or district",
            city,
            com.pikzu.core.designsystem.placesIn(province).map { it to it },
            onPick = onCity,
        )
    }
}

private fun JsonObject.string(key: String) = this[key]?.jsonPrimitive?.contentOrNull
private fun JsonObject.number(key: String) = this[key]?.jsonPrimitive?.doubleOrNull
private fun Double.clean() = if (this % 1.0 == 0.0) toLong().toString() else toString()

// ---- components -------------------------------------------------------------------------------

/** The category's own questions, each with the control that suits it. */
@Composable
fun CategoryFields(
    fields: List<FormField>,
    values: Map<String, String>,
    onScanned: (String, String) -> Unit = { _, _ -> },
    onChange: (String, String) -> Unit,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    Column(verticalArrangement = Arrangement.spacedBy(14.dp)) {
        for (field in fields) {
            val label = field.title + if (field.required) "" else " (optional)"
            when (field) {
                is FormField.Choice -> when (choiceWidget(field.options)) {
                    ChoiceWidget.Segmented -> SegmentedField(label, field.options, values[field.key]) { onChange(field.key, it) }
                    ChoiceWidget.Dropdown -> DropdownField(label, values[field.key]?.let(::humanize).orEmpty(), field.options.map { it to humanize(it) }) {
                        onChange(field.key, it)
                    }
                }
                is FormField.Text -> OutlinedTextField(
                    value = values[field.key].orEmpty(),
                    onValueChange = { v -> onChange(field.key, field.maxLength?.let { v.take(it) } ?: v) },
                    label = { Text(label) },
                    singleLine = !field.multiline,
                    minLines = if (field.multiline) 3 else 1,
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.fillMaxWidth(),
                    trailingIcon = if (field.barcode) {
                        {
                            IconButton(onClick = {
                                scanBarcode(context) { code ->
                                    onChange(field.key, code)
                                    onScanned(field.key, code)
                                }
                            }) { Icon(Icons.Rounded.QrCodeScanner, contentDescription = "Scan ${field.title}") }
                        }
                    } else {
                        null
                    },
                )
                is FormField.Number -> OutlinedTextField(
                    value = values[field.key].orEmpty(),
                    onValueChange = { onChange(field.key, it.filter { c -> c.isDigit() || c == '.' }.take(10)) },
                    label = { Text(label) },
                    suffix = unitOf(field.key)?.let { { Text(it) } },
                    supportingText = if (field.min != null || field.max != null) {
                        { Text(listOfNotNull(field.min?.let { "min ${it.clean()}" }, field.max?.let { "max ${it.clean()}" }).joinToString(" · ")) }
                    } else {
                        null
                    },
                    singleLine = true,
                    keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Decimal),
                    shape = MaterialTheme.shapes.medium,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
    }
}

@Composable
private fun SegmentedField(label: String, options: List<String>, selected: String?, onPick: (String) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(label, style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            options.forEachIndexed { i, option ->
                SegmentedButton(
                    selected = option == selected,
                    onClick = { onPick(option) },
                    shape = SegmentedButtonDefaults.itemShape(i, options.size),
                    label = { Text(humanize(option), maxLines = 1) },
                )
            }
        }
    }
}

/** Read-only dropdown: tap anywhere on the field to see the options. [options] are (value, label). */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun DropdownField(
    label: String,
    display: String,
    options: List<Pair<String, String>>,
    modifier: Modifier = Modifier,
    supporting: String? = null,
    onPick: (String) -> Unit,
) {
    var open by remember { mutableStateOf(false) }
    ExposedDropdownMenuBox(expanded = open, onExpandedChange = { open = it }, modifier = modifier) {
        OutlinedTextField(
            value = display,
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            placeholder = { Text("Select") },
            supportingText = supporting?.let { { Text(it) } },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open) },
            singleLine = true,
            shape = MaterialTheme.shapes.medium,
            modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryNotEditable),
        )
        DropdownMenu(expanded = open, onDismissRequest = { open = false }, modifier = Modifier.exposedDropdownSize(true)) {
            options.forEach { (value, text) ->
                DropdownMenuItem(
                    text = { Text(text, maxLines = 1, overflow = TextOverflow.Ellipsis) },
                    onClick = {
                        onPick(value)
                        open = false
                    },
                    contentPadding = ExposedDropdownMenuDefaults.ItemContentPadding,
                )
            }
        }
    }
}

/** Type-ahead dropdown: suggestions filter as you type, and any value can be entered. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
fun SuggestField(label: String, value: String, suggestions: List<String>, onChange: (String) -> Unit, modifier: Modifier = Modifier, limit: Int = 8) {
    var open by remember { mutableStateOf(false) }
    val matches = suggestions.filter { it.contains(value.trim(), ignoreCase = true) && !it.equals(value.trim(), ignoreCase = true) }.take(limit)
    ExposedDropdownMenuBox(expanded = open && matches.isNotEmpty(), onExpandedChange = { open = it }, modifier = modifier) {
        OutlinedTextField(
            value = value,
            onValueChange = {
                onChange(it.take(60))
                open = true
            },
            label = { Text(label) },
            trailingIcon = { ExposedDropdownMenuDefaults.TrailingIcon(expanded = open && matches.isNotEmpty()) },
            singleLine = true,
            shape = MaterialTheme.shapes.medium,
            modifier = Modifier.fillMaxWidth().menuAnchor(ExposedDropdownMenuAnchorType.PrimaryEditable),
        )
        DropdownMenu(expanded = open && matches.isNotEmpty(), onDismissRequest = { open = false }, modifier = Modifier.exposedDropdownSize(true)) {
            matches.forEach { city ->
                DropdownMenuItem(
                    text = { Text(city) },
                    onClick = {
                        onChange(city)
                        open = false
                    },
                    contentPadding = ExposedDropdownMenuDefaults.ItemContentPadding,
                )
            }
        }
    }
}

/** Opens Google's barcode scanner (books' EAN-13 / ISBN); [onCode] gets the digits. Cancel is silent. */
fun scanBarcode(context: android.content.Context, onCode: (String) -> Unit) {
    val options = com.google.mlkit.vision.codescanner.GmsBarcodeScannerOptions.Builder()
        .setBarcodeFormats(
            com.google.mlkit.vision.barcode.common.Barcode.FORMAT_EAN_13,
            com.google.mlkit.vision.barcode.common.Barcode.FORMAT_EAN_8,
            com.google.mlkit.vision.barcode.common.Barcode.FORMAT_UPC_A,
        )
        .build()
    com.google.mlkit.vision.codescanner.GmsBarcodeScanning.getClient(context, options).startScan()
        .addOnSuccessListener { code -> code.rawValue?.takeIf(String::isNotBlank)?.let(onCode) }
        .addOnFailureListener { android.widget.Toast.makeText(context, "Couldn't open the scanner. Type it instead.", android.widget.Toast.LENGTH_SHORT).show() }
}
