package com.pikzu.core.designsystem

import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.unit.dp
import java.time.Instant
import kotlin.math.roundToInt

/** Sale red: the one hot accent for deals. */
val SaleRed = Color(0xFFFF4D5E)

/** 20 for Rs 1,000 -> Rs 800; null when there is no (real) sale. */
fun percentOff(pricePaisa: Long, salePaisa: Long?): Int? =
    salePaisa?.takeIf { it < pricePaisa }?.let { ((pricePaisa - it) * 100.0 / pricePaisa).roundToInt() }

/** "Ends in 30 min" / "Ends in 5 h" / "Ends in 3 days"; null when open-ended or over. */
fun saleEndsLabel(endsAt: String?, now: Instant = Instant.now()): String? {
    val ms = (endsAt ?: return null).let { Instant.parse(it).toEpochMilli() - now.toEpochMilli() }
    return when {
        ms <= 0 -> null
        ms < 3_600_000 -> "Ends in ${(ms / 60_000).coerceAtLeast(1)} min"
        ms < 86_400_000 -> "Ends in ${ms / 3_600_000} h"
        else -> (ms / 86_400_000).let { if (it == 1L) "Ends in 1 day" else "Ends in $it days" }
    }
}

/** The was-price struck through and a "-20%" tag, shown next to the sale price. */
@Composable
fun WasPrice(pricePaisa: Long, salePaisa: Long?, modifier: Modifier = Modifier, ink: Color = MaterialTheme.colorScheme.onSurfaceVariant) {
    val off = percentOff(pricePaisa, salePaisa) ?: return
    Row(modifier, verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(formatNpr(pricePaisa), color = ink, style = MaterialTheme.typography.labelMedium, textDecoration = TextDecoration.LineThrough, maxLines = 1)
        Text(
            "-$off%",
            color = Color.White,
            style = MaterialTheme.typography.labelSmall,
            fontWeight = FontWeight.Bold,
            modifier = Modifier.clip(RoundedCornerShape(6.dp)).background(SaleRed).padding(horizontal = 5.dp, vertical = 1.dp),
        )
    }
}
