package com.pikzu.feature.sell

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.text.KeyboardOptions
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
import com.pikzu.core.designsystem.formatNpr
import com.pikzu.core.network.ListingDeal
import java.time.Duration
import java.time.Instant
import kotlin.math.roundToLong
import kotlinx.serialization.json.JsonElement
import kotlinx.serialization.json.JsonNull
import kotlinx.serialization.json.JsonPrimitive

/**
 * A listing's discount, as typed in rupees: [sale] is the price buyers pay. When [endsAt] is set
 * within [DEAL_WINDOW] it is a Deal (made on the Promotions page and featured with a countdown).
 */
data class DealDraft(
    val sale: String = "",
    /** ISO instant the sale ends; null = until removed. */
    val endsAt: String? = null,
)

enum class DiscountMode { Percent, Amount }

val DEAL_WINDOW: Duration = Duration.ofDays(3)

/** The sale price in whole rupees for [input] as % off (1-90) or Rs off; null when invalid. */
fun salePriceFrom(priceRs: Long?, mode: DiscountMode, input: String): Long? {
    val price = priceRs ?: return null
    val n = input.toLongOrNull() ?: return null
    val sale = when (mode) {
        DiscountMode.Percent -> if (n in 1..90) (price * (100 - n) / 100.0).roundToLong() else return null
        DiscountMode.Amount -> price - n
    }
    return sale.takeIf { it in 1 until price }
}

fun ListingDeal?.toDraft() = DealDraft(
    sale = this?.salePricePaisa?.let { (it / 100).toString() }.orEmpty(),
    endsAt = this?.saleEndsAt,
)

/** A seller-facing problem, or null (same rule as the API). */
fun dealProblem(price: String, d: DealDraft): String? {
    val sale = d.sale.toLongOrNull()
    val regular = price.toLongOrNull()
    return if (sale != null && regular != null && sale >= regular) "The sale price must be lower than the price" else null
}

/** True when the sale ends within the deal window (so it is featured as a Deal). */
fun isDeal(d: DealDraft, now: Instant = Instant.now()): Boolean =
    d.sale.isNotEmpty() && d.endsAt != null && Duration.between(now, Instant.parse(d.endsAt)) <= DEAL_WINDOW

/** API fields; JsonNull clears a value (plain nulls are dropped from requests). */
fun DealDraft.patchFields(): Map<String, JsonElement> {
    val salePaisa = sale.toLongOrNull()?.times(100)
    return mapOf(
        "salePricePaisa" to (salePaisa?.let(::JsonPrimitive) ?: JsonNull),
        "saleEndsAt" to (endsAt?.takeIf { salePaisa != null }?.let(::JsonPrimitive) ?: JsonNull),
    )
}

/** Discount as % off or Rs off; shows the price buyers will pay. Empty = no discount. */
@Composable
fun DealFields(price: String, deal: DealDraft, onChange: (DealDraft) -> Unit) {
    val priceRs = price.toLongOrNull()
    // Editing: start from the saved sale price, shown as Rs off.
    var mode by remember { mutableStateOf(if (deal.sale.isNotEmpty()) DiscountMode.Amount else DiscountMode.Percent) }
    var input by remember {
        mutableStateOf(deal.sale.toLongOrNull()?.let { s -> priceRs?.let { (it - s).toString() } }.orEmpty())
    }
    fun update(newMode: DiscountMode, newInput: String) {
        mode = newMode
        input = newInput
        onChange(deal.copy(sale = salePriceFrom(priceRs, newMode, newInput)?.toString().orEmpty(), endsAt = deal.endsAt.takeIf { newInput.isNotEmpty() }))
    }
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            SegmentedButton(mode == DiscountMode.Percent, { update(DiscountMode.Percent, "") }, SegmentedButtonDefaults.itemShape(0, 2)) { Text("% off") }
            SegmentedButton(mode == DiscountMode.Amount, { update(DiscountMode.Amount, "") }, SegmentedButtonDefaults.itemShape(1, 2)) { Text("Rs off") }
        }
        val sale = salePriceFrom(priceRs, mode, input)
        OutlinedTextField(
            input,
            { update(mode, it.filter(Char::isDigit).take(if (mode == DiscountMode.Percent) 2 else 9)) },
            Modifier.fillMaxWidth(),
            label = { Text(if (mode == DiscountMode.Percent) "Discount" else "Amount off") },
            prefix = if (mode == DiscountMode.Amount) ({ Text("Rs ") }) else null,
            suffix = if (mode == DiscountMode.Percent) ({ Text("%") }) else null,
            supportingText = {
                Text(
                    when {
                        input.isEmpty() -> "Optional"
                        priceRs == null -> "Set the price first"
                        sale == null -> if (mode == DiscountMode.Percent) "1–90%" else "Less than the price"
                        else -> "Buyers pay ${formatNpr(sale * 100)}"
                    },
                )
            },
            isError = input.isNotEmpty() && sale == null,
            singleLine = true,
            keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number),
            shape = MaterialTheme.shapes.medium,
        )
    }
}

/** "Open to offers": when on, buyers see Make offer; when off, the price is fixed. */
@androidx.compose.runtime.Composable
fun NegotiableRow(on: Boolean, onChange: (Boolean) -> Unit) {
    androidx.compose.foundation.layout.Row(
        verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
        horizontalArrangement = androidx.compose.foundation.layout.Arrangement.spacedBy(12.dp),
    ) {
        androidx.compose.foundation.layout.Column(androidx.compose.ui.Modifier.weight(1f)) {
            androidx.compose.material3.Text("Open to offers", style = androidx.compose.material3.MaterialTheme.typography.titleSmall)
            com.pikzu.core.designsystem.MutedText(if (on) "Buyers can offer a lower price; you accept, counter or decline." else "Fixed price: buyers can't make offers.")
        }
        androidx.compose.material3.Switch(on, onChange)
    }
}

