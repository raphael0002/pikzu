package com.pikzu.app

import android.Manifest
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import androidx.core.net.toUri
import androidx.core.app.NotificationCompat
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.google.firebase.FirebaseApp
import com.google.firebase.messaging.FirebaseMessaging
import com.google.firebase.messaging.FirebaseMessagingService
import com.google.firebase.messaging.RemoteMessage
import com.pikzu.core.network.PikzuApi
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch
import org.koin.android.ext.android.inject

/** FCM: keeps the device token registered with the API and shows order/chat notifications. */
class PushService : FirebaseMessagingService() {
    private val api: PikzuApi by inject()

    /** FCM (25.1+) targets the Firebase installation id; each register() call lands here. */
    override fun onRegistered(installationId: String) {
        scope.launch { runCatching { api.registerPushToken(installationId) } }
    }

    override fun onMessageReceived(message: RemoteMessage) {
        val title = message.notification?.title ?: return
        if (ContextCompat.checkSelfPermission(this, Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED) return
        val tap = PendingIntent.getActivity(
            this,
            0,
            Intent(Intent.ACTION_VIEW, deepLink(message.data).toUri(), this, MainActivity::class.java),
            PendingIntent.FLAG_IMMUTABLE or PendingIntent.FLAG_UPDATE_CURRENT,
        )
        val notification = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(com.pikzu.core.designsystem.R.drawable.pikzu_symbol)
            .setContentTitle(title)
            .setContentText(message.notification?.body)
            .setAutoCancel(true)
            .setContentIntent(tap)
            .build()
        NotificationManagerCompat.from(this).notify(message.messageId.hashCode(), notification)
    }

    companion object {
        const val CHANNEL = "orders"
        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)

        /** Where a push opens: the order, the chat, or home (handled by MainActivity). */
        fun deepLink(data: Map<String, String>): String =
            data["orderId"]?.let { "pikzu://order/$it" }
                ?: data["conversationId"]?.let { "pikzu://chat/$it" }
                ?: data["ticketId"]?.let { "pikzu://ticket/$it" }
                ?: data["listingId"]?.let { "pikzu://listing/$it" }
                ?: "pikzu://home"

        /** After sign-in (and at start-up) tie this device's token to the signed-in user. No-op without Firebase config. */
        fun registerCurrentToken(context: Context) {
            if (FirebaseApp.getApps(context).isEmpty()) return
            // The id arrives in onRegistered; signed-out calls are rejected by the API and retried after sign-in.
            FirebaseMessaging.getInstance().register()
        }
    }
}
