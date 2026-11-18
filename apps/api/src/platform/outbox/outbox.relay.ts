import { Injectable, Logger, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { reportError } from '../observability/report.js';
import { Outbox } from './outbox.js';

const IDLE_DELAY_MS = 500;
const ERROR_DELAY_MS = 5_000;

/** Worker-only loop that drains the outbox. Safe to run in many processes (SKIP LOCKED). */
@Injectable()
export class OutboxRelay implements OnApplicationBootstrap, OnApplicationShutdown {
  private readonly logger = new Logger(OutboxRelay.name);
  private timer: NodeJS.Timeout | undefined;
  private stopped = false;
  private running: Promise<void> | undefined;

  constructor(private readonly outbox: Outbox) {}

  onApplicationBootstrap(): void {
    this.schedule(0);
  }

  async onApplicationShutdown(): Promise<void> {
    this.stopped = true;
    clearTimeout(this.timer);
    await this.running;
  }

  private schedule(delayMs: number): void {
    if (this.stopped) return;
    this.timer = setTimeout(() => {
      this.running = this.tick();
    }, delayMs);
  }

  private async tick(): Promise<void> {
    try {
      const processed = await this.outbox.dispatchBatch();
      this.schedule(processed > 0 ? 0 : IDLE_DELAY_MS);
    } catch (error) {
      this.logger.error(error, 'outbox relay failed');
      reportError(error, { component: 'outbox-relay' });
      this.schedule(ERROR_DELAY_MS);
    }
  }
}
