package com.pikzu.core.network


private const val CLD_UPLOAD = "res.cloudinary.com/"

/**
 * Cloudinary delivery transform: AVIF/WebP by device support (f_auto), perceptual quality (q_auto),
 * resized to the slot. Same visual quality at a fraction of the bytes; other URLs pass through.
 */
fun cldSized(url: String?, width: Int): String? {
    if (url == null || CLD_UPLOAD !in url || "/image/upload/" !in url) return url
    return url.replaceFirst("/image/upload/", "/image/upload/f_auto,q_auto,c_limit,w_${cldWidth(width)}/")
}

private val CLD_WIDTHS = intArrayOf(160, 320, 480, 720, 1080, 1440)

/** Requested width rounded up to one of a few sizes: every slot hits the same cached rendition. */
fun cldWidth(width: Int): Int = CLD_WIDTHS.firstOrNull { it >= width } ?: CLD_WIDTHS.last()

/** Public link to a listing on the web storefront: `<web>/@shop/slug` (also how chat recognises it). */
fun shareUrl(webUrl: String, handle: String, slug: String): String = "${webUrl.trimEnd('/')}/@$handle/$slug"

fun ListingCard.shareLink(): String = shareUrl(BuildConfig.WEB_URL, seller.handle, slug)

/** Public shop page, e.g. https://pikzu.com/@ktm_thrift. */
fun shopLink(handle: String): String = "${BuildConfig.WEB_URL.trimEnd('/')}/@$handle"

/** The picture for a listing in a grid, map, share sheet or order: first photo, else clip poster. */
fun ListingCard.thumbUrl(width: Int = 480): String? =
    cldSized((cover ?: media?.poster)?.let(::resolveMediaUrl), width)
