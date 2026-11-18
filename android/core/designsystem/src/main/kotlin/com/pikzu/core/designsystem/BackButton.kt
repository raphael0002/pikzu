package com.pikzu.core.designsystem

import androidx.compose.ui.unit.Dp
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.rounded.ArrowBackIos
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp

/**
 * The one back button every nested page uses: a 44 dp tonal circle with a slim chevron, a light
 * haptic tick, and a frosted variant over photos and video ([onMedia]).
 */
@Composable
fun BackButton(onBack: () -> Unit, modifier: Modifier = Modifier, onMedia: Boolean = false, gap: Dp = 12.dp) {
    val haptics = LocalHapticFeedback.current
    // [gap] keeps whatever follows (the page title) from touching the button.
    val base = modifier.padding(end = gap).size(44.dp).clip(CircleShape)
    Box(
        (if (onMedia) base.glass() else base.background(MaterialTheme.colorScheme.surfaceContainerHigh))
            .clickable(onClickLabel = "Back", role = Role.Button) {
                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                onBack()
            },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            Icons.AutoMirrored.Rounded.ArrowBackIos,
            contentDescription = "Back",
            tint = if (onMedia) Color.White else MaterialTheme.colorScheme.onSurface,
            // The chevron's visual centre sits right of its box; nudge it to look centred.
            modifier = Modifier.size(18.dp),
        )
    }
}
