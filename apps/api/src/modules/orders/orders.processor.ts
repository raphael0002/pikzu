import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { reportJobFailure } from '../../platform/observability/report.js';
import { Injectable, type OnApplicationBootstrap, type OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@pikzu/db';
import { Queue, type Job } from 'bullmq';
import { Outbox } from '../../platform/outbox/outbox.js';
import { QUEUE } from '../../platform/queue/queues.js';
import { ORDER_STATE_CHANGED } from './order-state.service.js';
import { OrderSweeper } from './order-sweeper.js';

type OrdersJob =
  { name: 'release'; data: { orderId: string } } | { name: 'sweep'; data: Record<string, never> };

/** Worker-only: delayed release jobs plus the every-minute sweeper. */
@Processor(QUEUE.orders, { concurrency: 4 })
export class OrdersProcessor extends WorkerHost {
  constructor(private readonly sweeper: OrderSweeper) {
    super();
  }

  async process(job: Job): Promise<void> {
    const typed = job as unknown as OrdersJob;
    if (typed.name === 'release') await this.sweeper.releaseIfDue(typed.data.orderId);
    else await this.sweeper.sweep();
  }

  /** Retries exhausted: report it (transient failures that a retry fixes stay quiet). */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    reportJobFailure('orders', job, error);
  }
}

/** Worker-only: schedules the sweeper and turns delivery events into delayed release jobs. */
@Injectable()
export class OrdersScheduler implements OnModuleInit, OnApplicationBootstrap {
  constructor(
    @InjectQueue(QUEUE.orders) private readonly queue: Queue,
    private readonly outbox: Outbox,
    private readonly db: PrismaClient,
  ) {}

  onModuleInit(): void {
    this.outbox.on(ORDER_STATE_CHANGED, async ({ aggregateId, payload }) => {
      if (payload.to !== 'DELIVERED') return;
      const order = await this.db.order.findUnique({
        where: { id: aggregateId },
        select: { releaseAt: true },
      });
      if (!order?.releaseAt) return;
      // The job only nudges; the sweeper still catches it if Redis loses the job.
      await this.queue.add(
        'release',
        { orderId: aggregateId },
        { jobId: `release-${aggregateId}`, delay: Math.max(0, order.releaseAt.getTime() - Date.now()) },
      );
    });
  }

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler('orders-sweep', { every: 60_000 }, { name: 'sweep', data: {} });
  }
}
