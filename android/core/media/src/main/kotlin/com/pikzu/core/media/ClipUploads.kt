package com.pikzu.core.media

import android.app.ActivityManager
import androidx.annotation.OptIn
import androidx.media3.common.util.UnstableApi
import android.content.Context
import android.net.Uri
import android.os.Handler
import android.os.Looper
import androidx.media3.common.MediaItem
import androidx.media3.common.MimeTypes
import androidx.media3.effect.Presentation
import androidx.media3.transformer.Composition
import androidx.media3.transformer.EditedMediaItem
import androidx.media3.transformer.Effects
import androidx.media3.transformer.ExportException
import androidx.media3.transformer.ExportResult
import androidx.media3.transformer.Transformer
import androidx.work.BackoffPolicy
import androidx.work.Constraints
import androidx.work.CoroutineWorker
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.WorkInfo
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import androidx.work.workDataOf
import com.pikzu.core.network.ApiException
import com.pikzu.core.network.PikzuApi
import java.io.File
import java.io.IOException
import java.util.concurrent.TimeUnit
import kotlin.coroutines.resume
import kotlin.coroutines.resumeWithException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.flow.Flow
import kotlinx.coroutines.flow.map
import kotlinx.coroutines.suspendCancellableCoroutine
import kotlinx.coroutines.withContext
import org.koin.core.component.KoinComponent
import org.koin.core.component.inject

/**
 * Re-encodes a recorded clip to H.264/AAC before upload, sized for Nepali mobile data: 720p on
 * phones under 3 GB RAM (plan), 1080p otherwise. The server still makes its own renditions.
 */
@OptIn(UnstableApi::class)
suspend fun compressClip(context: Context, input: File): File = withContext(Dispatchers.Main) {
    val output = File(input.parentFile, input.nameWithoutExtension + "-upload.mp4")
    val memory = ActivityManager.MemoryInfo().also { context.getSystemService(ActivityManager::class.java).getMemoryInfo(it) }
    val shortSide = if (memory.totalMem < 3L * 1024 * 1024 * 1024) 720 else 1080
    suspendCancellableCoroutine { continuation ->
        val transformer = Transformer.Builder(context)
            .setVideoMimeType(MimeTypes.VIDEO_H264)
            .setAudioMimeType(MimeTypes.AUDIO_AAC)
            .addListener(object : Transformer.Listener {
                override fun onCompleted(composition: Composition, exportResult: ExportResult) {
                    input.delete()
                    continuation.resume(output)
                }

                override fun onError(composition: Composition, exportResult: ExportResult, exportException: ExportException) {
                    output.delete()
                    continuation.resumeWithException(exportException)
                }
            })
            .build()
        val item = EditedMediaItem.Builder(MediaItem.fromUri(Uri.fromFile(input)))
            .setEffects(Effects(emptyList(), listOf(Presentation.createForShortSide(shortSide))))
            .build()
        transformer.start(item, output.absolutePath)
        // Transformer is bound to the main looper it was created on.
        continuation.invokeOnCancellation { Handler(Looper.getMainLooper()).post { transformer.cancel() } }
    }
}

/** Background clip uploads that survive the app closing; retried with backoff when offline or on 5xx. */
object ClipUploads {
    private fun name(assetId: String) = "clip-upload-$assetId"

    fun enqueue(context: Context, assetId: String, file: File) {
        val request = OneTimeWorkRequestBuilder<ClipUploadWorker>()
            .setInputData(workDataOf(ClipUploadWorker.ASSET to assetId, ClipUploadWorker.FILE to file.absolutePath))
            .setConstraints(Constraints(requiredNetworkType = NetworkType.CONNECTED))
            .setBackoffCriteria(BackoffPolicy.EXPONENTIAL, 30, TimeUnit.SECONDS)
            .build()
        WorkManager.getInstance(context).enqueueUniqueWork(name(assetId), ExistingWorkPolicy.KEEP, request)
    }

    fun state(context: Context, assetId: String): Flow<WorkInfo.State?> =
        WorkManager.getInstance(context).getWorkInfosForUniqueWorkFlow(name(assetId)).map { it.firstOrNull()?.state }
}

class ClipUploadWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params), KoinComponent {
    private val api: PikzuApi by inject()

    override suspend fun doWork(): Result {
        val assetId = inputData.getString(ASSET) ?: return Result.failure()
        val file = inputData.getString(FILE)?.let(::File) ?: return Result.failure()
        return try {
            // A fresh URL each attempt: presigned URLs expire while work waits for a network.
            val target = try {
                api.refreshUpload(assetId)
            } catch (e: ApiException) {
                if (e.code == "UPLOAD_DONE") null else throw e
            }
            if (target != null) {
                if (!file.exists()) return Result.failure()
                // Resumable: 5 MiB parts; a retry skips the parts storage already has.
                val resumable = api.startResumable(assetId)
                if (resumable.uploadId != null) {
                    val count = ((file.length() + resumable.partSize - 1) / resumable.partSize).toInt().coerceAtLeast(1)
                    val stored = resumable.parts.filter { it.sizeBytes > 0 }.map { it.partNumber }.toSet()
                    val missing = (1..count).filter { it !in stored }
                    for (batch in missing.chunked(10)) {
                        api.partUrls(assetId, batch).urls.forEach { part ->
                            val offset = (part.partNumber - 1) * resumable.partSize
                            api.putPart(part.url, file, offset, minOf(resumable.partSize, file.length() - offset))
                        }
                    }
                    api.completeResumable(assetId)
                } else {
                    api.putFile(target, file)
                    api.completeUpload(assetId)
                }
            } else {
                api.completeUpload(assetId)
            }
            file.delete()
            Result.success()
        } catch (e: ApiException) {
            if (e.status >= 500) retryOrFail() else Result.failure(workDataOf(ERROR to e.message))
        } catch (_: IOException) {
            retryOrFail()
        }
    }

    private fun retryOrFail() = if (runAttemptCount < MAX_ATTEMPTS) Result.retry() else Result.failure()

    companion object {
        const val ASSET = "assetId"
        const val FILE = "file"
        const val ERROR = "error"
        private const val MAX_ATTEMPTS = 8
    }
}
