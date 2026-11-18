import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { reportJobFailure } from '../../platform/observability/report.js';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { QUEUE } from '../../platform/queue/queues.js';
import { ColdStorage } from './cold-storage.js';
import { LearnedRanker } from './ranker.js';
import { ListingArchive } from './listing-archive.js';
import { AccountDeletion } from '../identity/account-deletion.service.js';

/** Worker-only: purges listings archived over 30 days ago; moves unwatched clips to cold storage. */
@Processor(QUEUE.catalog, { concurrency: 1 })
export class CatalogProcessor extends WorkerHost {
  constructor(
    private readonly archive: ListingArchive,
    private readonly cold: ColdStorage,
    private readonly ranker: LearnedRanker,
    private readonly accounts: AccountDeletion,
  ) {
    super();
  }

  async process(job: Job): Promise<void> {
    if (job.name === 'cold-storage') await this.cold.run();
    else if (job.name === 'train-ranker') await this.ranker.train();
    else if (job.name === 'account-purge') await this.accounts.purgeDue();
    else await this.archive.purgeExpired();
  }

  /** Retries exhausted: report it (transient failures that a retry fixes stay quiet). */
  @OnWorkerEvent('failed')
  onFailed(job: Job | undefined, error: Error): void {
    reportJobFailure('catalog', job, error);
  }
}

@Injectable()
export class CatalogScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUE.catalog) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'archive-purge',
      { every: 6 * 3_600_000 },
      { name: 'purge', data: {} },
    );
    await this.queue.upsertJobScheduler(
      'train-ranker',
      { every: 7 * 24 * 3_600_000 },
      { name: 'train-ranker', data: {} },
    );
    await this.queue.upsertJobScheduler(
      'account-purge',
      { every: 24 * 3_600_000 },
      { name: 'account-purge', data: {} },
    );
    await this.queue.upsertJobScheduler(
      'cold-storage',
      { every: 24 * 3_600_000 },
      { name: 'cold-storage', data: {} },
    );
  }
}
