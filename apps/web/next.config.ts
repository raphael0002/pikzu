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
  return [
    "default-src 'self'",
    `script-src 'self' 'unsafe-inline'${dev ? " 'unsafe-eval'" : ''}`,
    "style-src 'self' 'unsafe-inline'",
    `img-src 'self' data: blob: https://res.cloudinary.com https://*.r2.dev https://tiles.openfreemap.org ${media}`,
    `media-src 'self' blob: https://res.cloudinary.com https://*.r2.dev ${media}`,
    `connect-src 'self' https://api.cloudinary.com https://*.r2.cloudflarestorage.com ${process.env.NEXT_PUBLIC_UPLOAD_ORIGIN ?? ''} https://tiles.openfreemap.org https://fcmregistrations.googleapis.com https://firebaseinstallations.googleapis.com https://*.ingest.sentry.io https://*.ingest.us.sentry.io ${media}${dev ? ' ws:' : ''}`,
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
  // Cloudinary photos go through a custom loader (f_auto,q_auto,w_*); R2 posters are already
  // WebP renditions and render unoptimized (see components/ui/img.tsx).
  images: {
    loader: 'custom',
    loaderFile: './src/lib/image-loader.ts',
    remotePatterns: [{ protocol: 'https', hostname: 'res.cloudinary.com' }],
  },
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
