package com.pikzu.core.designsystem

import android.graphics.Bitmap
import androidx.compose.foundation.Image
import androidx.compose.runtime.Composable
import androidx.compose.runtime.remember
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.pow
import kotlin.math.withSign

// BlurHash (https://blurha.sh): a ~28-char hash the API stores per clip, decoded to a tiny image so
// the feed shows the clip's colours instantly while the poster and video load.

private const val CHARS = "0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz#$%*+,-.:;=?@[]^_{|}~"

private fun decode83(s: String, from: Int, to: Int): Int? {
    var value = 0
    for (i in from until to) {
        val digit = CHARS.indexOf(s[i]).takeIf { it >= 0 } ?: return null
        value = value * 83 + digit
    }
    return value
}

private fun srgbToLinear(v: Int): Double {
    val c = v / 255.0
    return if (c <= 0.04045) c / 12.92 else ((c + 0.055) / 1.055).pow(2.4)
}

private fun linearToSrgb(v: Double): Int {
    val c = v.coerceIn(0.0, 1.0)
    return if (c <= 0.0031308) (c * 12.92 * 255 + 0.5).toInt() else ((1.055 * c.pow(1 / 2.4) - 0.055) * 255 + 0.5).toInt()
}

private fun components(hash: String): Pair<Int, Int>? {
    if (hash.length < 6) return null
    val size = decode83(hash, 0, 1) ?: return null
    val nx = size % 9 + 1
    val ny = size / 9 + 1
    return if (hash.length == 4 + 2 * nx * ny) nx to ny else null
}

/** The clip's average colour (ARGB), or null for a malformed hash. */
fun blurHashAverage(hash: String): Int? {
    components(hash) ?: return null
    return decode83(hash, 2, 6)?.let { it or (0xFF shl 24) }
}

/** ARGB pixels (row-major) for a [width]×[height] preview, or null for a malformed hash. */
fun decodeBlurHash(hash: String, width: Int, height: Int): IntArray? {
    val (nx, ny) = components(hash) ?: return null
    val maxAc = ((decode83(hash, 1, 2) ?: return null) + 1) / 166.0
    val colors = Array(nx * ny) { DoubleArray(3) }
    val dc = decode83(hash, 2, 6) ?: return null
    colors[0] = doubleArrayOf(srgbToLinear(dc shr 16), srgbToLinear((dc shr 8) and 255), srgbToLinear(dc and 255))
    for (i in 1 until nx * ny) {
        val ac = decode83(hash, 4 + i * 2, 6 + i * 2) ?: return null
        fun channel(q: Int): Double {
            val v = (q - 9) / 9.0
            return (v * v).withSign(v) * maxAc
        }
        colors[i] = doubleArrayOf(channel(ac / (19 * 19)), channel((ac / 19) % 19), channel(ac % 19))
    }
    val out = IntArray(width * height)
    for (y in 0 until height) {
        for (x in 0 until width) {
            var r = 0.0
            var g = 0.0
            var b = 0.0
            for (j in 0 until ny) {
                for (i in 0 until nx) {
                    val basis = cos(PI * x * i / width) * cos(PI * y * j / height)
                    val c = colors[i + j * nx]
                    r += c[0] * basis
                    g += c[1] * basis
                    b += c[2] * basis
                }
            }
            out[x + y * width] = (0xFF shl 24) or (linearToSrgb(r) shl 16) or (linearToSrgb(g) shl 8) or linearToSrgb(b)
        }
    }
    return out
}

/** Fills its bounds with the decoded hash (stretched; it's a blur anyway). Draws nothing if invalid. */
@Composable
fun BlurHashImage(hash: String?, modifier: Modifier = Modifier) {
    val bitmap = remember(hash) {
        hash?.let { decodeBlurHash(it, 20, 32) }?.let { Bitmap.createBitmap(it, 20, 32, Bitmap.Config.ARGB_8888).asImageBitmap() }
    } ?: return
    Image(bitmap, contentDescription = null, modifier = modifier, contentScale = ContentScale.FillBounds)
}
