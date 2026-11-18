import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { reportJobFailure } from '../../platform/observability/report.js';
import type { Job } from 'bullmq';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Queue } from 'bullmq';
import { QUEUE } from '../../platform/queue/queues.js';
import { ShipmentService } from './shipment.service.js';

/** Worker-only: courier status polling (fallback for missed webhooks). */
@Processor(QUEUE.logistics, { concurrency: 1 })
export class ShippingProcessor extends WorkerHost {
  constructor(private readonly shipments: ShipmentService) {
    super();
  }

  async process(): Promise<void> {
    await this.shipments.poll();
  }

  /** Retries exhausted: report it (transient failures that a retry fixes stay quiet). */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    reportJobFailure('logistics', job, error);
  }
}

@Injectable()
export class ShippingScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUE.logistics) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler('courier-poll', { every: 15 * 60_000 }, { name: 'poll', data: {} });
  }
}
