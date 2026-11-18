import type { NextConfig } from 'next';

/** The API is served from the same origin under /v1, so session cookies are first-party. */
const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

/**
 * Content-Security-Policy: our own scripts (Next's inline bootstrap needs 'unsafe-inline'),
 * images and video from Cloudinary, the media CDN and the API, map tiles, Sentry; no plugins,
 * no framing, forms only to ourselves.
 */
function contentSecurityPolicy(): string {
  const dev = process.env.NODE_ENV !== 'production';
  const media = [API_ORIGIN, process.env.NEXT_PUBLIC_MEDIA_ORIGIN].filter(Boolean).join(' ');
  const posthogHost = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  const posthogAssetsHost = posthogHost?.replace('.i.posthog.com', '-assets.i.posthog.com');
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${posthogAssetsHost ? ` ${posthogAssetsHost}` : ''}${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://res.cloudinary.com https://*.r2.dev https://tiles.openfreemap.org ${media}`,
    `media-src 'self' blob: https://res.cloudinary.com https://*.r2.dev ${media}`,
    `connect-src 'self' https://api.cloudinary.com https://tiles.openfreemap.org https://*.ingest.sentry.io https://*.ingest.us.sentry.io ${media}${posthogHost ? ` ${posthogHost}` : ''}${dev ? ' ws:' : ''}`,
    "font-src 'self' data:",
    "worker-src 'self' blob:",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    "frame-ancestors 'none'",
  ].join('; ');
}

const config: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Fewer build workers: page-data collection with one worker per core runs out of memory on
  // smaller build machines.
  experimental: { cpus: 4 },
  async rewrites() {
    return [{ source: '/v1/:path*', destination: `${API_ORIGIN}/v1/:path*` }];
  },
  async headers() {
    return [
      {
        source: '/:path*',
        headers: [
          { key: 'X-Content-Type-Options', value: 'nosniff' },
          { key: 'Referrer-Policy', value: 'strict-origin-when-cross-origin' },
          { key: 'X-Frame-Options', value: 'DENY' },
          { key: 'Permissions-Policy', value: 'camera=(), microphone=(), geolocation=(self)' },
          { key: 'Strict-Transport-Security', value: 'max-age=63072000; includeSubDomains' },
          { key: 'Content-Security-Policy', value: contentSecurityPolicy() },
        ],
      },
    ];
  },
};

export default config;
