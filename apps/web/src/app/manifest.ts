import type { MetadataRoute } from 'next';
import { THEME_COLOR } from '@/lib/tokens';

/** Installable PWA: iPhone users add Pikzu to their home screen before there is an iOS app. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: 'Pikzu',
    short_name: 'Pikzu',
    description: 'See it move, pay safe — pre-loved finds in Nepal.',
    start_url: '/',
    display: 'standalone',
    orientation: 'portrait',
    background_color: '#0B0B0D',
    theme_color: THEME_COLOR.dark,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
}
