import * as Sentry from '@sentry/nextjs';

// Browser error reporting; off unless NEXT_PUBLIC_SENTRY_DSN is set. PII is off by default; no replays.
const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
if (dsn) Sentry.init({ dsn });

export const onRouterTransitionStart = Sentry.captureRouterTransitionStart;
