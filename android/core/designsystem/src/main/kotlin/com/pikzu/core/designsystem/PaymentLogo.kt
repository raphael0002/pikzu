package com.pikzu.core.designsystem

import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.AccountBalance
import androidx.compose.material.icons.rounded.Payments
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/**
 * The payment method's own mark on a white tile: eSewa and Khalti (official brand marks),
 * a cash icon for cash on delivery and a bank icon for bank transfers.
 */
@Composable
fun PaymentLogo(method: String, modifier: Modifier = Modifier, size: Dp = 44.dp) {
    val shape = RoundedCornerShape(size * 0.3f)
    Box(
        modifier.size(size).clip(shape).background(Color.White).border(1.dp, Color.Black.copy(alpha = 0.06f), shape),
        contentAlignment = Alignment.Center,
    ) {
        when (method) {
            "esewa" -> Image(painterResource(R.drawable.ic_pay_esewa), contentDescription = "eSewa", modifier = Modifier.padding(size * 0.12f))
            "khalti" -> Image(painterResource(R.drawable.ic_pay_khalti), contentDescription = "Khalti", modifier = Modifier.padding(size * 0.14f))
            "bank", "connectips" -> Icon(Icons.Rounded.AccountBalance, contentDescription = "Bank", tint = Color(0xFF1E5BA8), modifier = Modifier.size(size * 0.55f))
            else -> Box(Modifier.size(size).background(Pikzu.colors.marigold), contentAlignment = Alignment.Center) {
                Icon(Icons.Rounded.Payments, contentDescription = "Cash on delivery", tint = Pikzu.colors.onMarigold, modifier = Modifier.size(size * 0.55f))
            }
        }
    }
}
