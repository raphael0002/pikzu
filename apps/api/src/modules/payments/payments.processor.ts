import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { reportJobFailure } from '../../platform/observability/report.js';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { QUEUE } from '../../platform/queue/queues.js';
import { PaymentService } from './payment.service.js';
import { PayoutService } from './payout.service.js';

/** Worker-only: payment reconciliation (every 5 min) and the daily payout batch. */
@Processor(QUEUE.payments, { concurrency: 1 })
export class PaymentsProcessor extends WorkerHost {
  constructor(
    private readonly payments: PaymentService,
    private readonly payouts: PayoutService,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name === 'reconcile') await this.payments.reconcile();
    if (job.name === 'payouts') await this.payouts.runDailyBatch(new Date());
  }

  /** Retries exhausted: report it (transient failures that a retry fixes stay quiet). */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    reportJobFailure('payments', job, error);
  }
}

@Injectable()
export class PaymentsScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUE.payments) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'payments-reconcile',
      { every: 5 * 60_000 },
      { name: 'reconcile', data: {} },
    );
    // 10:00 Nepal time (UTC+05:45) = 04:15 UTC.
    await this.queue.upsertJobScheduler(
      'payouts-daily',
      { pattern: '15 4 * * *', tz: 'UTC' },
      { name: 'payouts', data: {} },
    );
  }
}
