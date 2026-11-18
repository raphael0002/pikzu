package com.pikzu.feature.chat

import com.pikzu.core.network.ApiException
import com.pikzu.core.network.ChatEvent
import com.pikzu.core.network.PikzuApi
import com.pikzu.core.network.apiCall
import kotlin.coroutines.cancellation.CancellationException
import kotlinx.coroutines.currentCoroutineContext
import kotlinx.coroutines.delay
import kotlinx.coroutines.flow.MutableSharedFlow
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.SharedFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.isActive

/**
 * One live chat connection for the whole app (Server-Sent Events). Screens subscribe to [events];
 * the tab badge reads [unread]. While the app is visible [run] keeps the stream open, acks delivery
 * of incoming messages, and reconnects with capped backoff. After a drop it emits "reconnected" so
 * open screens backfill anything they missed. Without a stream, screens fall back to polling.
 */
class ChatLive(private val api: PikzuApi) {
    private val _events = MutableSharedFlow<ChatEvent>(extraBufferCapacity = 64)
    val events: SharedFlow<ChatEvent> = _events

    private val _unread = MutableStateFlow(0)
    val unread: StateFlow<Int> = _unread

    private val _connected = MutableStateFlow(false)
    val connected: StateFlow<Boolean> = _connected

    suspend fun refreshUnread() {
        apiCall { api.unreadCount() }.onSuccess { _unread.value = it }.onFailure { if (it is ApiException && it.status == 401) _unread.value = 0 }
    }

    /** Call from a coroutine tied to the app being started; returns only when cancelled. */
    suspend fun run() {
        var backoff = 1_000L
        while (currentCoroutineContext().isActive) {
            refreshUnread()
            var opened = false
            try {
                api.chatEvents().collect { event ->
                    if (!opened) {
                        opened = true
                        _connected.value = true
                        backoff = 1_000L
                    }
                    if (event.type == "ping") return@collect
                    if (event.type == "message" || event.type == "offer") {
                        event.conversationId?.let { id -> apiCall { api.markDelivered(id) } }
                        refreshUnread()
                    }
                    _events.emit(event)
                }
            } catch (cancelled: CancellationException) {
                _connected.value = false
                throw cancelled
            } catch (error: Exception) {
                // Signed out: nothing to stream; check again later without hammering the server.
                if (error is ApiException && error.status == 401) backoff = 15_000L
            }
            _connected.value = false
            if (opened) _events.emit(ChatEvent(type = "reconnected"))
            delay(backoff)
            backoff = (backoff * 2).coerceAtMost(30_000L)
        }
    }
}
