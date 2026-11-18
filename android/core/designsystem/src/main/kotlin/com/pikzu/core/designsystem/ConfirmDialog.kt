package com.pikzu.core.designsystem

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.spring
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.WarningAmber
import androidx.compose.material3.BasicAlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp

/** What to ask before an action. [danger] = destructive / irreversible (red); otherwise an update. */
data class Confirmation(
    val title: String,
    val body: String,
    val confirm: String,
    val danger: Boolean = false,
    val icon: ImageVector = Icons.Rounded.WarningAmber,
    val action: () -> Unit,
)

/**
 * One place for "are you sure?". Screens call [ask]; [Host] renders the dialog. The action only
 * runs on the explicit confirm button; tapping outside, back, or Cancel does nothing.
 */
@Stable
class Confirmer {
    var pending by mutableStateOf<Confirmation?>(null)
        private set

    fun ask(confirmation: Confirmation) {
        pending = confirmation
    }

    fun ask(title: String, body: String, confirm: String, danger: Boolean = false, icon: ImageVector = Icons.Rounded.WarningAmber, action: () -> Unit) =
        ask(Confirmation(title, body, confirm, danger, icon, action))

    @Composable
    fun Host() {
        val c = pending ?: return
        ConfirmDialog(c, onDismiss = { pending = null }, onConfirm = {
            pending = null
            c.action()
        })
    }
}

@Composable
fun rememberConfirmer(): Confirmer = remember { Confirmer() }

/** Expressive confirmation: icon in a cookie shape that pops in, title, body, stacked actions. */
@Composable
fun ConfirmDialog(c: Confirmation, onDismiss: () -> Unit, onConfirm: () -> Unit) {
    val accent = if (c.danger) Pikzu.colors.danger else Pikzu.colors.marigold
    val onAccent = if (c.danger) Color.White else Pikzu.colors.onMarigold
    val pop = remember { Animatable(0.6f) }
    LaunchedEffect(Unit) { pop.animateTo(1f, spring(dampingRatio = 0.5f, stiffness = 500f)) }
    BasicAlertDialog(onDismissRequest = onDismiss) {
        Surface(shape = RoundedCornerShape(32.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest, tonalElevation = 6.dp) {
            Column(
                Modifier.padding(start = 24.dp, end = 24.dp, top = 28.dp, bottom = 16.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                Box(
                    Modifier
                        .size(64.dp)
                        .graphicsLayer {
                            scaleX = pop.value
                            scaleY = pop.value
                        }
                        .clip(MaterialShapes.Cookie9Sided.toShape())
                        .background(accent.copy(alpha = 0.16f)),
                    contentAlignment = Alignment.Center,
                ) { Icon(c.icon, null, tint = accent, modifier = Modifier.size(30.dp)) }
                Text(c.title, style = MaterialTheme.typography.headlineSmall, textAlign = TextAlign.Center)
                Text(c.body, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
                Column(Modifier.fillMaxWidth().padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    Button(
                        onClick = onConfirm,
                        modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                        shapes = ButtonDefaults.shapes(),
                        colors = ButtonDefaults.buttonColors(containerColor = accent, contentColor = onAccent),
                    ) { Text(c.confirm, style = MaterialTheme.typography.labelLarge) }
                    TextButton(onClick = onDismiss, modifier = Modifier.fillMaxWidth().heightIn(min = 48.dp)) {
                        Text("Cancel", style = MaterialTheme.typography.labelLarge)
                    }
                }
            }
        }
    }
}
