import type { Metadata, Viewport } from 'next';
import { Noto_Sans_Devanagari, Rethink_Sans } from 'next/font/google';
import type { ReactNode } from 'react';
import { AppShell } from '@/components/shell/app-shell';
import { ShapeDefs } from '@/components/ui/shapes';
import { ThemeScript } from '@/lib/theme';
import { THEME_COLOR } from '@/lib/tokens';
import './globals.css';
import { Providers } from './providers';

const rethink = Rethink_Sans({ subsets: ['latin'], variable: '--font-rethink', display: 'swap' });
const devanagari = Noto_Sans_Devanagari({
  subsets: ['devanagari'],
  variable: '--font-devanagari',
  display: 'swap',
  preload: false,
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? 'http://localhost:3000'),
  title: { default: 'Pikzu — See it move, pay safe', template: '%s · Pikzu' },
  description:
    'Pre-loved fashion and sneakers in Nepal with a real video of every item and your money protected until it arrives.',
  applicationName: 'Pikzu',
  appleWebApp: { capable: true, title: 'Pikzu', statusBarStyle: 'black-translucent' },
  // Split P kit (05-web): app/icon.svg is the tile; these cover older browsers and iOS.
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

export const viewport: Viewport = {
  themeColor: [
    { media: '(prefers-color-scheme: light)', color: THEME_COLOR.light },
    { media: '(prefers-color-scheme: dark)', color: THEME_COLOR.dark },
  ],
  width: 'device-width',
  initialScale: 1,
  viewportFit: 'cover',
};

export default function RootLayout({ children, modal }: { children: ReactNode; modal: ReactNode }) {
  return (
    <html lang="en" className={`${rethink.variable} ${devanagari.variable}`} suppressHydrationWarning>
      <head>
        <ThemeScript />
        {process.env.NEXT_PUBLIC_MEDIA_ORIGIN && (
          <link rel="preconnect" href={process.env.NEXT_PUBLIC_MEDIA_ORIGIN} crossOrigin="" />
        )}
        <link rel="preconnect" href="https://res.cloudinary.com" crossOrigin="" />
      </head>
      <body className="bg-bg font-sans text-body-m text-text antialiased">
        <ShapeDefs />
        <Providers>
          <AppShell>{children}</AppShell>
          {modal}
        </Providers>
      </body>
    </html>
  );
}
