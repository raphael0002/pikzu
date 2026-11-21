import type { Metadata } from 'next';
import { Inter } from 'next/font/google';
import { Suspense, type ReactNode } from 'react';
import { AdminShell } from '@/components/admin-shell';
import './globals.css';
import { Providers } from './providers';

const inter = Inter({ subsets: ['latin'], variable: '--font-inter', display: 'swap' });

export const metadata: Metadata = {
  title: { default: 'Pikzu Admin', template: '%s · Pikzu Admin' },
  robots: { index: false, follow: false },
  // Split P kit (05-web): same tab icon as the storefront.
  icons: {
    icon: [
      { url: '/favicon.ico', sizes: 'any' },
      { url: '/favicon.svg', type: 'image/svg+xml' },
    ],
    apple: '/apple-touch-icon.png',
  },
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className={`dark ${inter.variable}`}>
      <body className="font-sans antialiased">
        <Providers>
          <AdminShell>
            {/* Tables keep their state in the URL (useSearchParams needs a boundary). */}
            <Suspense>{children}</Suspense>
          </AdminShell>
        </Providers>
      </body>
    </html>
  );
}
