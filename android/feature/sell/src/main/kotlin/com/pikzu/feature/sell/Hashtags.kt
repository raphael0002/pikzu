package com.pikzu.feature.sell

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.InputChip
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.SuggestionChip
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import com.pikzu.core.designsystem.MutedText
import com.pikzu.core.network.TrendingTag
import kotlinx.coroutines.delay

const val MAX_HASHTAGS = 10

private val MARKS = setOf(Character.NON_SPACING_MARK, Character.COMBINING_SPACING_MARK, Character.ENCLOSING_MARK)

/** "#Streetwear NP" -> "streetwear_np"; null when empty, all digits, or over 30 characters (matches the API). */
fun normalizeTag(raw: String): String? {
    val tag = raw.trim().trimStart('#').trim().lowercase().replace(Regex("\\s+"), "_")
        .filter { it.isLetterOrDigit() || it == '_' || Character.getType(it).toByte() in MARKS }
    return tag.takeIf { it.isNotEmpty() && it.length <= 30 && !it.all(Char::isDigit) }
}

/** Adds [raw] at the end unless it's invalid, already there, or the list is full. */
fun addTag(tags: List<String>, raw: String): List<String> {
    val tag = normalizeTag(raw) ?: return tags
    return if (tag in tags || tags.size >= MAX_HASHTAGS) tags else tags + tag
}

/**
 * Free hashtags: type any tag, or pick an existing one. Each shows how many live listings use it,
 * so sellers join tags buyers already follow. Ideas (brand, product, category) show when the
 * field is empty.
 */
@OptIn(ExperimentalLayoutApi::class)
@Composable
fun HashtagPicker(
    tags: List<String>,
    onChange: (List<String>) -> Unit,
    ideas: List<String>,
    search: suspend (String) -> List<TrendingTag>,
) {
    var query by remember { mutableStateOf("") }
    var found by remember { mutableStateOf(listOf<TrendingTag>()) }
    LaunchedEffect(query) {
        delay(200) // type-ahead debounce
        found = search(normalizeTag(query).orEmpty())
    }
    fun pick(raw: String) {
        onChange(addTag(tags, raw))
        query = ""
    }
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        if (tags.isNotEmpty()) {
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                tags.forEach { tag ->
                    InputChip(
                        selected = true,
                        onClick = { onChange(tags - tag) },
                        label = { Text("#$tag") },
                        trailingIcon = { Icon(Icons.Rounded.Close, "Remove #$tag", Modifier.size(16.dp)) },
                        shape = CircleShape,
                    )
                }
            }
        }
        if (tags.size < MAX_HASHTAGS) {
            OutlinedTextField(
                query,
                { query = it.take(31) },
                Modifier.fillMaxWidth(),
                label = { Text("Add a hashtag") },
                prefix = { Text("#") },
                singleLine = true,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { pick(query) }),
                trailingIcon = {
                    if (normalizeTag(query) != null) IconButton(onClick = { pick(query) }) { Icon(Icons.Rounded.Add, "Add") }
                },
                supportingText = { Text("${tags.size}/$MAX_HASHTAGS") },
                shape = MaterialTheme.shapes.medium,
            )
            val typed = normalizeTag(query)
            val options = buildList<Pair<String, Int?>> {
                found.filter { it.tag !in tags }.forEach { add(it.tag to it.count) }
                if (typed == null) ideas.filter { idea -> idea !in tags && none { it.first == idea } }.forEach { add(it to null) }
            }.take(12)
                        FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                options.forEach { (tag, count) ->
                    SuggestionChip(
                        onClick = { pick(tag) },
                        label = { Text(if (count == null) "#$tag" else "#$tag · ${usesLabel(count)}") },
                        shape = CircleShape,
                    )
                }
            }
        }
    }
}

private fun usesLabel(count: Int) = if (count == 1) "1 listing" else "$count listings"
