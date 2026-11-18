import { InjectQueue, OnWorkerEvent, Processor, WorkerHost } from '@nestjs/bullmq';
import { reportJobFailure } from '../../platform/observability/report.js';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { Queue, type Job } from 'bullmq';
import { QUEUE } from '../../platform/queue/queues.js';
import type { MediaJob } from './media.service.js';
import { VideoPipelineService } from './video-pipeline.service.js';

/** Worker-only. Transcoding is CPU-bound: keep concurrency near the vCPU count. */
@Processor(QUEUE.media, { concurrency: 2 })
export class MediaProcessor extends WorkerHost {
  constructor(private readonly pipeline: VideoPipelineService) {
    super();
  }

  async process(job: Job<MediaJob>): Promise<void> {
    if (job.name === 'quality-track') await this.pipeline.qualityTrack();
    else await this.pipeline.process(job.data.assetId);
  }

  @OnWorkerEvent('failed')
  async onFailed(job: Job<MediaJob> | undefined, error: Error): Promise<void> {
    reportJobFailure('media', job, error);
    if (job?.name === 'quality-track') return;
    if (job && job.attemptsMade >= (job.opts.attempts ?? 1))
      await this.pipeline.markFailed(job.data.assetId, error);
  }
}

/** Daily: popular clips get their HEVC quality-track rendition. */
@Injectable()
export class MediaScheduler implements OnApplicationBootstrap {
  constructor(@InjectQueue(QUEUE.media) private readonly queue: Queue) {}

  async onApplicationBootstrap(): Promise<void> {
    await this.queue.upsertJobScheduler(
      'quality-track',
      { every: 24 * 3_600_000 },
      { name: 'quality-track', data: { assetId: '' } },
    );
  }
}
