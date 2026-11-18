import 'server-only';
import { SeverityNumber, type Logger } from '@opentelemetry/api-logs';
import { OTLPLogExporter } from '@opentelemetry/exporter-logs-otlp-http';
import { resourceFromAttributes } from '@opentelemetry/resources';
import { BatchLogRecordProcessor, LoggerProvider } from '@opentelemetry/sdk-logs';

let logger: Logger | undefined;
let initialized = false;

/** Configures a logger that exports only PostHog instrumentation added in this module. */
export function initializePostHogLogCapture(): void {
  if (initialized) return;
  initialized = true;

  const token = process.env.NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN;
  const host = process.env.NEXT_PUBLIC_POSTHOG_HOST;
  if (!token || !host) {
    if (process.env.NODE_ENV !== 'production') {
      const missingVariable = token ? 'NEXT_PUBLIC_POSTHOG_HOST' : 'NEXT_PUBLIC_POSTHOG_PROJECT_TOKEN';
      console.warn(
        `${missingVariable} variable required by PostHog is missing or un-configured, this causes events to be silently missed. This error stops appearing once ${missingVariable} is configured`,
      );
    }
    return;
  }

  const loggerProvider = new LoggerProvider({
    resource: resourceFromAttributes({ 'service.name': 'pikzu-web' }),
    processors: [
      new BatchLogRecordProcessor({
        exporter: new OTLPLogExporter({
          url: new URL('/i/v1/logs', host).toString(),
          headers: {
            Authorization: `Bearer ${token}`,
            'Content-Type': 'application/json',
          },
        }),
      }),
    ],
  });

  logger = loggerProvider.getLogger('pikzu-posthog');
  logger.emit({
    body: 'PostHog dedicated log capture initialized',
    severityNumber: SeverityNumber.INFO,
    attributes: { component: 'posthog_log_capture' },
  });
}

/** Emits a purpose-built PostHog log without exporting the application's existing loggers. */
export function emitPostHogLog(body: string, attributes: Record<string, string | number | boolean>): void {
  initializePostHogLogCapture();
  logger?.emit({ body, severityNumber: SeverityNumber.INFO, attributes });
}
