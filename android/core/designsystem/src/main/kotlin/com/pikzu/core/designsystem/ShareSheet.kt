package com.pikzu.core.designsystem

import androidx.compose.material.icons.rounded.Forum
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Check
import androidx.compose.material.icons.rounded.Link
import androidx.compose.material.icons.rounded.MoreHoriz
import androidx.compose.material.icons.rounded.Sms
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.Text
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.ImageBitmap
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import android.graphics.Bitmap
import android.graphics.Canvas
import coil3.compose.AsyncImage
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** What is being shared: a listing or a shop. [link] is the public web page (with preview tags). */
data class ShareContent(val title: String, val subtitle: String, val link: String, val imageUrl: String? = null)

/** Apps worth a direct button in Nepal, in order; only installed ones show (manifest <queries>). */
private val TARGETS = listOf(
    "com.whatsapp" to "WhatsApp",
    "com.facebook.orca" to "Messenger",
    "com.viber.voip" to "Viber",
    "com.instagram.android" to "Instagram",
    "org.telegram.messenger" to "Telegram",
    "com.facebook.katana" to "Facebook",
)

private class Target(val pkg: String, val label: String, val icon: ImageBitmap)

/** Installed messengers with their own launcher icons (official artwork, never redrawn). */
private fun installedTargets(context: Context): List<Target> = TARGETS.mapNotNull { (pkg, label) ->
    runCatching {
        val pm = context.packageManager
        if (pm.getLaunchIntentForPackage(pkg) == null) return@runCatching null
        val bitmap = Bitmap.createBitmap(128, 128, Bitmap.Config.ARGB_8888)
        pm.getApplicationIcon(pkg).apply { setBounds(0, 0, 128, 128) }.draw(Canvas(bitmap))
        Target(pkg, label, bitmap.asImageBitmap())
    }.getOrNull()
}

private fun ShareContent.message() = "$title · $subtitle on Pikzu\n$link"

/**
 * Pikzu's share sheet: a preview of what is shared, one tap to the messengers people use, copy
 * link with a confirming tick, SMS, and the system sheet as the fallback.
 */
@Composable
fun ShareSheet(content: ShareContent, onDismiss: () -> Unit, onChat: (() -> Unit)? = null) {
    val context = LocalContext.current
    val targets = remember { installedTargets(context) }
    val sheet = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    var copied by remember { mutableStateOf(false) }
    LaunchedEffect(copied) {
        if (copied) {
            delay(1_400)
            copied = false
        }
    }

    // Hide the sheet first, then hand over to the other app: no sheet flashing behind it.
    fun launch(intent: Intent) {
        scope.launch { sheet.hide() }.invokeOnCompletion {
            onDismiss()
            runCatching { context.startActivity(intent.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)) }
        }
    }
    fun send(pkg: String?) = Intent(Intent.ACTION_SEND).setType("text/plain")
        .putExtra(Intent.EXTRA_SUBJECT, content.title)
        .putExtra(Intent.EXTRA_TEXT, content.message())
        .apply { if (pkg != null) setPackage(pkg) }

    ModalBottomSheet(onDismissRequest = onDismiss, sheetState = sheet) {
        Column(
            Modifier.fillMaxWidth().navigationBarsPadding().padding(horizontal = 20.dp).padding(bottom = 20.dp),
            verticalArrangement = Arrangement.spacedBy(20.dp),
        ) {
            Text("Share", style = MaterialTheme.typography.titleLarge)
            Row(
                Modifier.fillMaxWidth().clip(MaterialTheme.shapes.large).background(MaterialTheme.colorScheme.surfaceContainerLowest).padding(12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                AsyncImage(
                    content.imageUrl,
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.size(56.dp).clip(RoundedCornerShape(14.dp)).background(MaterialTheme.colorScheme.surfaceContainerHigh),
                )
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(content.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Text(content.subtitle, style = MaterialTheme.typography.bodyMedium, maxLines = 1)
                    Text(
                        content.link.removePrefix("https://").removePrefix("http://"),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
            FlowRow(
                Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
                maxItemsInEachRow = 4,
            ) {
                // Pikzu chat first: the link shows up in the conversation as a product card.
                if (onChat != null) {
                    ShareTarget("Pikzu chat", Modifier.weight(1f), onClick = {
                        scope.launch { sheet.hide() }.invokeOnCompletion {
                            onDismiss()
                            onChat()
                        }
                    }) { IconCircle(Icons.Rounded.Forum, highlighted = true) }
                }
                targets.forEach { t ->
                    ShareTarget(t.label, Modifier.weight(1f), onClick = { launch(send(t.pkg)) }) {
                        Image(t.icon, contentDescription = null, modifier = Modifier.size(52.dp).clip(CircleShape))
                    }
                }
                ShareTarget(if (copied) "Copied" else "Copy link", Modifier.weight(1f), onClick = {
                    context.getSystemService(ClipboardManager::class.java)?.setPrimaryClip(ClipData.newPlainText(content.title, content.link))
                    copied = true
                }) {
                    AnimatedContent(copied, transitionSpec = { (scaleIn() + fadeIn()) togetherWith fadeOut() }, label = "copied") { done ->
                        IconCircle(if (done) Icons.Rounded.Check else Icons.Rounded.Link, highlighted = done)
                    }
                }
                ShareTarget("Message", Modifier.weight(1f), onClick = {
                    launch(Intent(Intent.ACTION_SENDTO, Uri.parse("smsto:")).putExtra("sms_body", content.message()))
                }) { IconCircle(Icons.Rounded.Sms) }
                ShareTarget("More", Modifier.weight(1f), onClick = { launch(Intent.createChooser(send(null), "Share")) }) {
                    IconCircle(Icons.Rounded.MoreHoriz)
                }
                // Pad the last row so its tiles keep the width of a full row.
                val tiles = targets.size + 3 + (if (onChat != null) 1 else 0)
                repeat((4 - tiles % 4) % 4) { Box(Modifier.weight(1f)) }
            }
        }
    }
}

@Composable
private fun ShareTarget(label: String, modifier: Modifier = Modifier, onClick: () -> Unit, icon: @Composable () -> Unit) {
    Column(
        modifier.clip(MaterialTheme.shapes.medium).expressiveClickable(onClick = onClick).padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        icon()
        Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1, textAlign = TextAlign.Center)
    }
}

@Composable
private fun IconCircle(icon: ImageVector, highlighted: Boolean = false) {
    Box(
        Modifier.size(52.dp).clip(CircleShape).background(if (highlighted) Pikzu.colors.protectedMoney else MaterialTheme.colorScheme.surfaceContainerHigh),
        contentAlignment = Alignment.Center,
    ) {
        Icon(icon, null, tint = if (highlighted) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.onSurface)
    }
}
