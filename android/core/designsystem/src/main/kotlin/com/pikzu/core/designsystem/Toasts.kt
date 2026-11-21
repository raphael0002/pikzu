package com.pikzu.core.designsystem

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.CheckCircle
import androidx.compose.material.icons.rounded.ErrorOutline
import androidx.compose.material.icons.rounded.Info
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.semantics.LiveRegionMode
import androidx.compose.ui.semantics.liveRegion
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow

enum class ToastTone { Info, Success, Error }

data class ToastMessage(val text: String, val tone: ToastTone = ToastTone.Info, val id: Long = System.nanoTime())

/**
 * App-wide toasts, styled like the web's: a pill near the bottom with a tone icon. Call
 * [Toasts.show] from anywhere (view models, callbacks); [ToastHost] in the app root shows them.
 */
object Toasts {
    internal val flow = MutableSharedFlow<ToastMessage>(extraBufferCapacity = 4, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    fun show(text: String, tone: ToastTone = ToastTone.Info) {
        flow.tryEmit(ToastMessage(text, tone))
    }

    fun success(text: String) = show(text, ToastTone.Success)

    fun error(text: String) = show(text, ToastTone.Error)
}

/** Shows the latest toast for 3.5 s (errors 5 s); a newer one replaces it. */
@Composable
fun ToastHost(modifier: Modifier = Modifier) {
    var current by remember { mutableStateOf<ToastMessage?>(null) }
    var visible by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        Toasts.flow.collect {
            current = it
            visible = true
        }
    }
    LaunchedEffect(current?.id) {
        val shown = current ?: return@LaunchedEffect
        delay(if (shown.tone == ToastTone.Error) 5_000 else 3_500)
        if (current?.id == shown.id) visible = false
    }
    Box(modifier.fillMaxWidth().padding(horizontal = 16.dp), contentAlignment = Alignment.BottomCenter) {
        AnimatedVisibility(
            visible = visible,
            enter = slideInVertically { it / 2 } + fadeIn(),
            exit = slideOutVertically { it / 2 } + fadeOut(),
        ) {
            val toast = current ?: return@AnimatedVisibility
            val (icon, tint) = when (toast.tone) {
                ToastTone.Success -> Icons.Rounded.CheckCircle to Pikzu.colors.protectedMoney
                ToastTone.Error -> Icons.Rounded.ErrorOutline to Pikzu.colors.danger
                ToastTone.Info -> Icons.Rounded.Info to MaterialTheme.colorScheme.inverseOnSurface
            }
            Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.inverseSurface,
                contentColor = MaterialTheme.colorScheme.inverseOnSurface,
                shadowElevation = 6.dp,
                modifier = Modifier.widthIn(max = 520.dp).semantics { liveRegion = LiveRegionMode.Polite },
            ) {
                Row(
                    Modifier.padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Icon(icon, null, tint = tint, modifier = Modifier.size(20.dp))
                    Text(toast.text, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
    }
}
