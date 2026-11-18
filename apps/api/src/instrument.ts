/**
 * Loaded with `node --import ./dist/instrument.js` so it runs before any app module is imported
 * (OpenTelemetry must hook pg/ioredis/http as they load). Everything here is off until configured:
 *   SENTRY_DSN                    → error reporting (scopes isolated per request via AsyncLocalStorage)
 *   OTEL_EXPORTER_OTLP_ENDPOINT   → traces over OTLP/HTTP (Grafana Alloy/Tempo, or any collector)
 * Sentry v11 registers no tracer provider of its own, so the two do not compete.
 */
import { register } from 'node:module';
import { getNodeAutoInstrumentations } from '@opentelemetry/auto-instrumentations-node';
import { OTLPTraceExporter } from '@opentelemetry/exporter-trace-otlp-http';
import { NodeSDK } from '@opentelemetry/sdk-node';
import * as Sentry from '@sentry/node';

const role = process.argv[1]?.includes('worker') ? 'worker' : 'api';
const release = process.env.npm_package_version;

if (process.env.SENTRY_DSN) {
  Sentry.init({
    dsn: process.env.SENTRY_DSN,
    environment: process.env.SENTRY_ENVIRONMENT ?? process.env.NODE_ENV ?? 'development',
    release,
    serverName: `pikzu-${role}`,
    // Errors only (no tracesSampleRate): tracing goes through OpenTelemetry below. PII is off by default.
  });
}

if (process.env.OTEL_EXPORTER_OTLP_ENDPOINT) {
  // ESM: patch modules as they are imported, not only when required.
  register('@opentelemetry/instrumentation/hook.mjs', import.meta.url);
  const sdk = new NodeSDK({
    serviceName: process.env.OTEL_SERVICE_NAME ?? `pikzu-${role}`,
    traceExporter: new OTLPTraceExporter(),
    instrumentations: [
      getNodeAutoInstrumentations({
        // Noise: every file read becomes a span.
        '@opentelemetry/instrumentation-fs': { enabled: false },
      }),
    ],
  });
  sdk.start();
  const stop = (): void => void sdk.shutdown();
  process.once('SIGTERM', stop);
  process.once('SIGINT', stop);
}
