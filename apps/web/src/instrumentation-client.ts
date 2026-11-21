// Browser error reporting; off unless NEXT_PUBLIC_SENTRY_DSN is set. PII is off by default; no
// replays. Loaded lazily: the SDK stays out of the first-load JS (and out entirely without a DSN).
type SentryModule = typeof import('@sentry/nextjs');

const dsn = process.env.NEXT_PUBLIC_SENTRY_DSN;
let sentry: SentryModule | undefined;
if (dsn) {
  void import('@sentry/nextjs').then((mod) => {
    sentry = mod;
    mod.init({ dsn });
  });
}

export const onRouterTransitionStart = (...args: Parameters<SentryModule['captureRouterTransitionStart']>) =>
  sentry?.captureRouterTransitionStart(...args);
