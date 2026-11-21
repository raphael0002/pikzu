package com.pikzu.core.designsystem

import android.annotation.SuppressLint
import android.graphics.Bitmap
import android.webkit.WebResourceRequest
import android.webkit.WebView
import android.webkit.WebViewClient
import androidx.activity.compose.BackHandler
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Close
import androidx.compose.material.icons.rounded.Lock
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.LinearProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import kotlinx.coroutines.channels.BufferOverflow
import kotlinx.coroutines.flow.MutableSharedFlow

/** A wallet page to show in the app, and what to do if the buyer closes it without finishing. */
data class PaymentRequest(val url: String, val onClosed: () -> Unit = {})

/**
 * eSewa / Khalti / connectIPS checkout inside the app (no external browser). Call [open] from
 * anywhere; [PaymentHost] in the app root shows it full screen and hands the `pikzu://payment`
 * return link back to the app's deep-link handling.
 */
object InAppPayment {
    internal val requests = MutableSharedFlow<PaymentRequest>(extraBufferCapacity = 1, onBufferOverflow = BufferOverflow.DROP_OLDEST)

    fun open(url: String, onClosed: () -> Unit = {}) {
        requests.tryEmit(PaymentRequest(url, onClosed))
    }
}

/**
 * Full-screen secure payment page: close button, padlock with the site's address, a loading bar,
 * and back that steps back inside the wallet first. [onReturn] gets the app link the wallet
 * redirects to when it's done (paid, failed or cancelled).
 */
@SuppressLint("SetJavaScriptEnabled")
@Composable
fun PaymentHost(onReturn: (String) -> Unit) {
    var request by remember { mutableStateOf<PaymentRequest?>(null) }
    var host by remember { mutableStateOf("") }
    var progress by remember { mutableIntStateOf(0) }
    var web by remember { mutableStateOf<WebView?>(null) }
    var confirmClose by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) {
        InAppPayment.requests.collect {
            request = it
            host = ""
            progress = 0
        }
    }

    val close: (Boolean) -> Unit = { cancelled ->
        val r = request
        request = null
        web?.destroy()
        web = null
        if (cancelled) r?.onClosed?.invoke()
    }

    AnimatedVisibility(
        visible = request != null,
        enter = slideInVertically { it },
        exit = slideOutVertically { it },
    ) {
        val current = request ?: return@AnimatedVisibility
        BackHandler {
            val w = web
            if (w != null && w.canGoBack()) w.goBack() else confirmClose = true
        }
        Column(Modifier.fillMaxSize().background(MaterialTheme.colorScheme.surface).statusBarsPadding().navigationBarsPadding()) {
            Row(
                Modifier.fillMaxWidth().height(56.dp).padding(start = 4.dp, end = 16.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(4.dp),
            ) {
                IconButton(onClick = { confirmClose = true }) { Icon(Icons.Rounded.Close, "Close payment") }
                Column(Modifier.weight(1f)) {
                    Text("Secure payment", style = MaterialTheme.typography.titleSmall)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(Icons.Rounded.Lock, null, Modifier.size(12.dp), tint = Pikzu.colors.protectedMoney)
                        Text(
                            host.ifEmpty { "Connecting…" },
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            maxLines = 1,
                            overflow = TextOverflow.Ellipsis,
                        )
                    }
                }
            }
            Box(Modifier.fillMaxWidth().height(2.dp)) {
                if (progress in 1..99) {
                    LinearProgressIndicator(progress = { progress / 100f }, modifier = Modifier.fillMaxWidth().height(2.dp))
                } else {
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant)
                }
            }
            AndroidView(
                modifier = Modifier.fillMaxSize(),
                factory = { ctx ->
                    WebView(ctx).apply {
                        settings.javaScriptEnabled = true
                        settings.domStorageEnabled = true
                        webChromeClient = object : android.webkit.WebChromeClient() {
                            override fun onProgressChanged(view: WebView, newProgress: Int) {
                                progress = newProgress
                            }
                        }
                        webViewClient = object : WebViewClient() {
                            override fun shouldOverrideUrlLoading(view: WebView, req: WebResourceRequest): Boolean {
                                val url = req.url.toString()
                                return when {
                                    // The wallet is done: back to the app (order page + toast).
                                    url.startsWith("pikzu://") -> {
                                        close(false)
                                        onReturn(url)
                                        true
                                    }
                                    req.url.scheme == "https" || req.url.scheme == "http" -> false
                                    // intent:, esewa:, tel: … are not followed inside the page.
                                    else -> true
                                }
                            }

                            override fun onPageStarted(view: WebView, url: String?, favicon: Bitmap?) {
                                host = runCatching { android.net.Uri.parse(url).host.orEmpty() }.getOrDefault("")
                            }
                        }
                        loadUrl(current.url)
                        web = this
                    }
                },
            )
        }
        if (confirmClose) {
            androidx.compose.material3.AlertDialog(
                onDismissRequest = { confirmClose = false },
                title = { Text("Leave payment?") },
                text = { Text("Your order stays reserved for 30 minutes. You can finish paying from Orders.") },
                confirmButton = {
                    androidx.compose.material3.TextButton(onClick = {
                        confirmClose = false
                        close(true)
                    }) { Text("Leave") }
                },
                dismissButton = {
                    androidx.compose.material3.TextButton(onClick = { confirmClose = false }) { Text("Keep paying") }
                },
            )
        }
    }
}
