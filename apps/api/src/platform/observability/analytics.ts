import { Injectable, Logger, type OnApplicationShutdown } from '@nestjs/common';
import { PostHog } from 'posthog-node';
import { AppConfig } from '../config/config.module.js';
import { Outbox } from '../outbox/outbox.js';

/**
 * Product KPIs to PostHog, from the outbox (so they are counted once, after commit): orders
 * created, every order state change (payment success, delivery, disputes, COD refusals) and
 * clip processing results (upload success rate). Off unless POSTHOG_API_KEY is set. No PII:
 * ids only, and events are not tied to person profiles.
 */
@Injectable()
export class Analytics implements OnApplicationShutdown {
  private readonly logger = new Logger('Analytics');
  private readonly client: PostHog | null;

  constructor(config: AppConfig, outbox: Outbox) {
    const key = config.env.POSTHOG_API_KEY;
    this.client = key
      ? new PostHog(key, { host: config.env.POSTHOG_HOST, flushAt: 20, flushInterval: 10_000 })
      : null;
    if (!this.client) return;
    outbox.on('order.created', async ({ aggregateId }) =>
      this.track(aggregateId, 'order_created', { orderId: aggregateId }),
    );
    outbox.on('order.state_changed', async ({ aggregateId, payload }) =>
      this.track(aggregateId, 'order_state_changed', {
        orderId: aggregateId,
        from: payload.from as string | undefined,
        to: payload.to as string | undefined,
        reason: payload.reason as string | undefined,
      }),
    );
    outbox.on('media.ready', async ({ aggregateId }) =>
      this.track(aggregateId, 'clip_processed', { assetId: aggregateId, ok: true }),
    );
    outbox.on('media.rejected', async ({ aggregateId, payload }) =>
      this.track(aggregateId, 'clip_processed', {
        assetId: aggregateId,
        ok: false,
        reason: payload.reason as string | undefined,
      }),
    );
  }

  track(
    distinctId: string,
    event: string,
    properties: Record<string, string | number | boolean | undefined>,
  ): void {
    try {
      this.client?.capture({
        distinctId,
        event,
        properties: { ...properties, $process_person_profile: false },
      });
    } catch (error) {
      // Analytics never breaks the flow that produced the event.
      this.logger.warn(`analytics capture failed: ${String(error)}`);
    }
  }

  async onApplicationShutdown(): Promise<void> {
    await this.client?.shutdown();
  }
}
