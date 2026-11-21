package com.pikzu.feature.sell

import androidx.compose.material.icons.rounded.CalendarMonth
import androidx.compose.material.icons.rounded.ChevronLeft
import androidx.compose.material.icons.rounded.ChevronRight
import androidx.compose.material.icons.rounded.QrCodeScanner
import androidx.compose.material.icons.Icons
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material3.ExperimentalMaterial3Api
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
import androidx.compose.ui.unit.dp
import com.pikzu.core.designsystem.DropdownField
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

    /** A calendar date (YYYY-MM-DD) or, with [month], a month (YYYY-MM, e.g. expiry). */
    data class Date(
        override val key: String,
        override val title: String,
        override val required: Boolean,
        val month: Boolean,
        /** No past dates/months (expiry). */
        val futureOnly: Boolean,
    ) : FormField
}

/** Same rules as the web form: `format: month`, a "YYYY-MM" title, or the expiry key. */
private fun isMonthField(key: String, prop: JsonObject) =
    prop.string("format") == "month" || "YYYY-MM" in (prop.string("title") ?: "") || key == "expiry"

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
            prop.string("type") == "string" && (prop.string("format") == "date" || isMonthField(key, prop)) ->
                FormField.Date(key, title, key in required, month = isMonthField(key, prop), futureOnly = key == "expiry")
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
            is FormField.Date -> if (!value.matches(Regex(if (field.month) "\\d{4}-\\d{2}" else "\\d{4}-\\d{2}-\\d{2}"))) return "Pick a ${field.title.lowercase()}"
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
                is FormField.Date -> DateField(label, field, values[field.key]) { onChange(field.key, it) }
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
        .addOnFailureListener { com.pikzu.core.designsystem.Toasts.error("Couldn't open the scanner. Type it instead.") }
}

// ---- date and month pickers ---------------------------------------------------------------

private val MONTHS = java.time.Month.entries.map { it.getDisplayName(java.time.format.TextStyle.SHORT, java.util.Locale.ENGLISH) }

/** "2027-03" -> "March 2027"; "2027-03-14" -> "14 Mar 2027"; anything else as is. */
fun dateLabel(value: String?, month: Boolean): String {
    if (value.isNullOrBlank()) return ""
    return runCatching {
        if (month) {
            val ym = java.time.YearMonth.parse(value)
            "${ym.month.getDisplayName(java.time.format.TextStyle.FULL, java.util.Locale.ENGLISH)} ${ym.year}"
        } else {
            java.time.LocalDate.parse(value).format(java.time.format.DateTimeFormatter.ofPattern("d MMM yyyy", java.util.Locale.ENGLISH))
        }
    }.getOrDefault(value)
}

/** Read-only field that opens a calendar (dates) or a month grid (months) instead of typing. */
@OptIn(ExperimentalMaterial3Api::class)
@Composable
private fun DateField(label: String, field: FormField.Date, value: String?, onPick: (String) -> Unit) {
    var open by remember { mutableStateOf(false) }
    androidx.compose.foundation.layout.Box {
        OutlinedTextField(
            value = dateLabel(value, field.month),
            onValueChange = {},
            readOnly = true,
            label = { Text(label) },
            placeholder = { Text(if (field.month) "Pick month" else "Pick date") },
            supportingText = if (field.futureOnly) ({ Text("Month and year printed on the pack") }) else null,
            trailingIcon = { Icon(Icons.Rounded.CalendarMonth, null) },
            singleLine = true,
            shape = MaterialTheme.shapes.medium,
            modifier = Modifier.fillMaxWidth(),
        )
        // The whole field opens the picker (a read-only text field would take the tap otherwise).
        androidx.compose.foundation.layout.Box(
            Modifier.matchParentSize().clickable(onClickLabel = "Choose ${field.title}") { open = true },
        )
    }
    if (!open) return
    if (field.month) {
        MonthPickerDialog(value, field.futureOnly, onDismiss = { open = false }) {
            onPick(it)
            open = false
        }
    } else {
        val state = androidx.compose.material3.rememberDatePickerState(
            initialSelectedDateMillis = value?.let { runCatching { java.time.LocalDate.parse(it).toEpochDay() * 86_400_000 }.getOrNull() },
        )
        androidx.compose.material3.DatePickerDialog(
            onDismissRequest = { open = false },
            confirmButton = {
                androidx.compose.material3.TextButton(onClick = {
                    state.selectedDateMillis?.let { onPick(java.time.LocalDate.ofEpochDay(it / 86_400_000).toString()) }
                    open = false
                }) { Text("OK") }
            },
            dismissButton = { androidx.compose.material3.TextButton(onClick = { open = false }) { Text("Cancel") } },
        ) { androidx.compose.material3.DatePicker(state) }
    }
}

/** Year stepper over a 4x3 month grid; past months are off when [futureOnly]. */
@Composable
private fun MonthPickerDialog(value: String?, futureOnly: Boolean, onDismiss: () -> Unit, onPick: (String) -> Unit) {
    val now = java.time.YearMonth.now()
    val initial = value?.let { runCatching { java.time.YearMonth.parse(it) }.getOrNull() }
    var year by remember { mutableStateOf((initial ?: now).year) }
    androidx.compose.material3.AlertDialog(
        onDismissRequest = onDismiss,
        confirmButton = { androidx.compose.material3.TextButton(onClick = onDismiss) { Text("Cancel") } },
        title = {
            androidx.compose.foundation.layout.Row(verticalAlignment = androidx.compose.ui.Alignment.CenterVertically) {
                IconButton(onClick = { year-- }, enabled = !futureOnly || year > now.year) {
                    Icon(Icons.Rounded.ChevronLeft, "Previous year")
                }
                Text("$year", Modifier.weight(1f), textAlign = androidx.compose.ui.text.style.TextAlign.Center)
                IconButton(onClick = { year++ }, enabled = year < now.year + 15) {
                    Icon(Icons.Rounded.ChevronRight, "Next year")
                }
            }
        },
        text = {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                MONTHS.chunked(3).forEachIndexed { row, names ->
                    androidx.compose.foundation.layout.Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        names.forEachIndexed { col, name ->
                            val ym = java.time.YearMonth.of(year, row * 3 + col + 1)
                            androidx.compose.material3.FilterChip(
                                selected = ym == initial,
                                enabled = !futureOnly || !ym.isBefore(now),
                                onClick = { onPick(ym.toString()) },
                                label = { Text(name, Modifier.fillMaxWidth(), textAlign = androidx.compose.ui.text.style.TextAlign.Center) },
                                modifier = Modifier.weight(1f),
                            )
                        }
                    }
                }
            }
        },
    )
}
