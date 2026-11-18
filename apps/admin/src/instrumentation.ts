import * as Sentry from '@sentry/nextjs';

/** Server-side error reporting; off unless SENTRY_DSN is set (PII off by default). */
export function register(): void {
  if (!process.env.SENTRY_DSN) return;
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV,
  });
}

export const onRequestError = Sentry.captureRequestError;
