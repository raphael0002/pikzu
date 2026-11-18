import type { MetadataRoute } from 'next';

/** Installable PWA: iPhone users add Pikzu to their home screen before there is an iOS app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Pikzu',
    short_name: 'Pikzu',
    description: 'See it move, pay safe — pre-loved finds in Nepal.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0B0B0F',
    theme_color: '#0B0B0F',
    icons: [{ src: '/icon.svg', sizes: 'any', type: 'image/svg+xml', purpose: 'any' }],
  };
}
