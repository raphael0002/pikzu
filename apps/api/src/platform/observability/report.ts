import * as Sentry from '@sentry/node';
import type { Job } from 'bullmq';

/** Sends an unexpected error to Sentry (no-op when SENTRY_DSN is unset). */
export function reportError(error: unknown, context: Record<string, string | number | undefined> = {}): void {
  Sentry.captureException(error, { tags: context });
}

/**
 * BullMQ `failed` hook: report only once retries are exhausted, so transient errors that a
 * retry fixes do not page anyone.
 */
export function reportJobFailure(queue: string, job: Job | undefined, error: Error): void {
  if (job && job.attemptsMade < (job.opts.attempts ?? 1)) return;
  reportError(error, { queue, jobName: job?.name, jobId: job?.id });
}
