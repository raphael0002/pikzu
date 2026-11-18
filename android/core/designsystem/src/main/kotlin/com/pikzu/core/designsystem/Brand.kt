package com.pikzu.core.designsystem

import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** The Pikzu wordmark (vector, tintable). Width follows from [height] (about 2:1). */
@Composable
fun PikzuWordmark(modifier: Modifier = Modifier, height: Dp = 28.dp, tint: Color = MaterialTheme.colorScheme.onSurface) {
    Icon(painterResource(R.drawable.pikzu_wordmark), contentDescription = "Pikzu", modifier.height(height).width(height * (49.1f / 24f)), tint = tint)
}

/** The Pikzu symbol (play, cart, chat, heart), tintable. */
@Composable
fun PikzuSymbol(modifier: Modifier = Modifier, size: Dp = 32.dp, tint: Color = MaterialTheme.colorScheme.onSurface) {
    Icon(painterResource(R.drawable.pikzu_symbol), contentDescription = null, modifier.size(size), tint = tint)
}
