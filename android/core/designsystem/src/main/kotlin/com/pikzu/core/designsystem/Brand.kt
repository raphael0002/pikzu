package com.pikzu.core.designsystem

import androidx.compose.foundation.Image
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp

/** Split P artwork (logo kit): white P on dark surfaces, black P on light; the heel stays orange. */
@Composable
private fun onDark() = MaterialTheme.colorScheme.surface.luminance() < 0.5f

/** The "pikzu" wordmark. Width follows from [height] (about 2:1). Never tinted (brand rules). */
@Composable
fun PikzuWordmark(modifier: Modifier = Modifier, height: Dp = 28.dp, dark: Boolean = onDark()) {
    Image(
        painterResource(if (dark) R.drawable.pikzu_wordmark else R.drawable.pikzu_wordmark_light),
        contentDescription = "Pikzu",
        modifier = modifier.height(height).width(height * (511.43f / 256f)),
    )
}

/** The Split P mark. */
@Composable
fun PikzuSymbol(modifier: Modifier = Modifier, size: Dp = 32.dp, dark: Boolean = onDark()) {
    Image(
        painterResource(if (dark) R.drawable.pikzu_symbol else R.drawable.pikzu_symbol_light),
        contentDescription = null,
        modifier = modifier.size(size),
    )
}
