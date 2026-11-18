package com.pikzu.feature.feed

import android.content.Context
import android.net.ConnectivityManager
import androidx.annotation.OptIn
import androidx.core.content.edit
import androidx.media3.common.MediaItem
import androidx.media3.common.Player
import androidx.media3.common.util.UnstableApi
import androidx.media3.database.StandaloneDatabaseProvider
import androidx.media3.datasource.cache.LeastRecentlyUsedCacheEvictor
import androidx.media3.datasource.cache.SimpleCache
import androidx.media3.exoplayer.ExoPlayer
import androidx.media3.exoplayer.source.preload.DefaultPreloadManager
import androidx.media3.exoplayer.source.preload.DefaultPreloadManager.PreloadStatus
import androidx.media3.exoplayer.source.preload.TargetPreloadStatusControl
import com.pikzu.core.network.ListingMedia
import com.pikzu.core.network.resolveMediaUrl
import java.io.File

/** How much the current connection should spend on video (plan: rendition by network type + data saver). */
enum class NetworkBudget { Unmetered, Metered, DataSaver }

/** The in-app data saver (You → Settings) or Android's own both force the 480p, no-preload budget. */
fun budgetFor(appDataSaver: Boolean, systemDataSaver: Boolean, metered: Boolean): NetworkBudget = when {
    appDataSaver || systemDataSaver -> NetworkBudget.DataSaver
    metered -> NetworkBudget.Metered
    else -> NetworkBudget.Unmetered
}

fun networkBudget(context: Context): NetworkBudget {
    val cm = context.getSystemService(ConnectivityManager::class.java)
    return budgetFor(
        appDataSaver = FeedPrefs.dataSaver(context),
        systemDataSaver = cm.restrictBackgroundStatus == ConnectivityManager.RESTRICT_BACKGROUND_STATUS_ENABLED,
        metered = cm.isActiveNetworkMetered,
    )
}

/** Best rendition the budget allows, falling back to whatever the clip has. */
fun pickRendition(media: ListingMedia?, budget: NetworkBudget, hevc: Boolean = false): String? {
    if (media == null) return null
    // HEVC 720p is ~40% smaller than H.264 720p: on mobile data it wins whenever the phone can
    // decode it in hardware.
    val h720 = media.h720.takeIf { hevc }
    val order = when (budget) {
        NetworkBudget.Unmetered -> listOf(media.r1080, media.r720, media.r480)
        // Longer clips on mobile data stream adaptively (HLS): quality follows the connection.
        NetworkBudget.Metered -> listOf(media.hls, h720, media.r720, media.r480, media.r1080)
        NetworkBudget.DataSaver -> listOf(media.r240, media.r480, media.r720, media.r1080)
    }
    return order.firstOrNull { it != null }?.let { resolveMediaUrl(it) }
}

/** True when the phone has a hardware HEVC decoder (checked once). */
val hasHevcDecoder: Boolean by lazy {
    android.media.MediaCodecList(android.media.MediaCodecList.REGULAR_CODECS).codecInfos.any { info ->
        !info.isEncoder && info.supportedTypes.any { it.equals("video/hevc", ignoreCase = true) } &&
            (android.os.Build.VERSION.SDK_INT < 29 || info.isHardwareAccelerated)
    }
}

/** Clips to prefetch ahead (blueprint: 2–3 on Wi-Fi, 1 on mobile data, none with data saver). */
fun preloadDepth(budget: NetworkBudget): Int = when (budget) {
    NetworkBudget.Unmetered -> 2
    NetworkBudget.Metered -> 1
    NetworkBudget.DataSaver -> 0
}

/** Small feed settings that must survive restarts. */
object FeedPrefs {
    private fun prefs(context: Context) = context.applicationContext.getSharedPreferences("pikzu.feed", Context.MODE_PRIVATE)

    fun muted(context: Context): Boolean = prefs(context).getBoolean("muted", false)
    fun setMuted(context: Context, muted: Boolean) = prefs(context).edit { putBoolean("muted", muted) }

    fun dataSaver(context: Context): Boolean = prefs(context).getBoolean("data_saver", false)
    fun setDataSaver(context: Context, on: Boolean) = prefs(context).edit { putBoolean("data_saver", on) }

    /** The first-run interest picker was answered (or skipped): never ask again on this device. */
    fun interestsAsked(context: Context): Boolean = prefs(context).getBoolean("interests_asked", false)
    fun setInterestsAsked(context: Context) = prefs(context).edit { putBoolean("interests_asked", true) }
}

/** Shared on-disk video cache: swiping back, or re-opening the app, replays from disk. */
@OptIn(UnstableApi::class)
private object FeedCache {
    @Volatile private var cache: SimpleCache? = null

    fun get(context: Context): SimpleCache = cache ?: synchronized(this) {
        cache ?: SimpleCache(
            File(context.cacheDir, "feed-video"),
            LeastRecentlyUsedCacheEvictor(256L * 1024 * 1024),
            StandaloneDatabaseProvider(context),
        ).also { cache = it }
    }
}

/**
 * One ExoPlayer plus Media3's preload manager for the vertical feed: the next clip has its first
 * 3 s buffered and its neighbours prepared, so swipes start instantly (plan: fast first frame).
 * In data-saver mode nothing is preloaded: the next clip loads only once the user swipes to it.
 * Owned by the FeedViewModel, so it survives tab switches (no re-buffer, no black flash).
 */
@OptIn(UnstableApi::class)
class FeedPlayer(context: Context) {
    private var current = 0
    /** One slot per feed page (listing id → clip); the clip is null for photo posts. */
    private val items = mutableListOf<Pair<String, MediaItem?>>()
    /** How many clips ahead to buffer the first seconds of (0 turns prefetch off). */
    var preloadDepth = 1

    private val control = TargetPreloadStatusControl<Int, PreloadStatus> { index ->
        val ahead = index - current
        when {
            preloadDepth == 0 -> PreloadStatus.PRELOAD_STATUS_NOT_PRELOADED
            // The next clip(s): first seconds in the cache, ready to start instantly.
            ahead in 1..preloadDepth -> PreloadStatus.specifiedRangeLoaded(if (ahead == 1) 3_000L else 1_500L)
            // One step further (and the one just left): tracks selected, so a fast swipe still starts quickly.
            ahead == preloadDepth + 1 || ahead == -1 -> PreloadStatus.PRELOAD_STATUS_TRACKS_SELECTED
            else -> PreloadStatus.PRELOAD_STATUS_NOT_PRELOADED
        }
    }
    private val builder = DefaultPreloadManager.Builder(context.applicationContext, control)
        .setCache(FeedCache.get(context.applicationContext))
    private val preload = builder.build()
    val player: ExoPlayer = builder.buildExoPlayer(ExoPlayer.Builder(context.applicationContext)).apply {
        repeatMode = Player.REPEAT_MODE_ONE
    }

    val size: Int get() = items.size

    /** Playback speed chosen in the clip menu; kept for every clip until changed. */
    var speed = 1f
        set(value) {
            field = value
            player.setPlaybackSpeed(value)
        }

    /** Registers clips for the next pages in order; the page index is the preload ranking. */
    fun append(urls: List<Pair<String, String>>) {
        for ((id, url) in urls) {
            val item = url.takeIf { it.isNotEmpty() }?.let { MediaItem.Builder().setMediaId(id).setUri(it).build() }
            if (item != null) preload.add(item, items.size)
            items += id to item
        }
        preload.invalidate()
    }

    fun play(index: Int) {
        val item = items.getOrNull(index)?.second
        if (item == null) {
            current = index
            // A photo post: stop the previous clip so its sound doesn't play under the photos.
            player.stop()
            preload.setCurrentPlayingIndex(index)
            preload.invalidate()
            return
        }
        if (index == current && player.currentMediaItem?.mediaId == item.mediaId && player.playbackState != Player.STATE_IDLE) {
            player.play()
            return
        }
        current = index
        preload.setCurrentPlayingIndex(index)
        preload.invalidate()
        val source = preload.getMediaSource(item)
        if (source != null) player.setMediaSource(source) else player.setMediaItem(item)
        player.setPlaybackSpeed(speed)
        player.prepare()
        player.play()
    }

    /**
     * Drops some clips (not interested) and re-ranks the rest so preload indices match pages again.
     * ponytail: re-adds every remaining item; fine for a feed page of tens, bytes stay in the disk cache.
     */
    fun remove(ids: Set<String>) {
        if (items.none { it.first in ids }) return
        val keep = items.filter { it.first !in ids }
        items.mapNotNull { it.second }.forEach { preload.remove(it) }
        items.clear()
        keep.forEach { slot ->
            slot.second?.let { preload.add(it, items.size) }
            items += slot
        }
        preload.invalidate()
    }

    /** Drop every clip (tab change / refresh); the player itself is reused. */
    fun reset() {
        player.stop()
        player.clearMediaItems()
        preload.reset()
        items.clear()
        current = 0
    }

    fun release() {
        preload.release()
        player.release()
    }
}
