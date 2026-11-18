import { createHash } from 'node:crypto';
import { createReadStream } from 'node:fs';
import { copyFile, mkdtemp, readdir, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Injectable, Logger } from '@nestjs/common';
import { PrismaClient, type MediaAsset, type Prisma } from '@pikzu/db';
import { encode } from 'blurhash';
import { AppConfig } from '../../platform/config/config.module.js';
import { run } from '../../platform/exec.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import { StorageService } from '../../platform/storage/storage.service.js';
import {
  BLURHASH_FRAME,
  CLIP_LIMITS,
  DISPUTE_CLIP_LIMITS,
  RENDITIONS,
  WATERMARK_FONT_FILE,
  WATERMARK_TEXT_FILE,
  blurhashFrameArgs,
  safeInput,
  parseProbe,
  posterArgs,
  HLS_MIN_SEC,
  QUALITY_TRACK_COMPLETES,
  hlsMaster,
  hlsVariantArgs,
  hevcArgs,
  planRenditions,
  watermarkTag,
  renditionArgs,
  validateClip,
  type ClipProbe,
} from './video-rules.js';

const ORIGINAL = 'original';
const watermarkDate = new Intl.DateTimeFormat('en-GB', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'Asia/Kathmandu',
});

/**
 * Server-side clip pipeline (never trust the phone's encode):
 * download → ffprobe validate → sha256 dedupe → 3 watermarked renditions → poster → blurhash.
 * Idempotent: safe to re-run after a crash or duplicate job.
 */
@Injectable()
export class VideoPipelineService {
  private readonly logger = new Logger(VideoPipelineService.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly storage: StorageService,
    private readonly outbox: Outbox,
    private readonly config: AppConfig,
  ) {}

  async process(assetId: string): Promise<void> {
    const asset = await this.db.mediaAsset.findUnique({ where: { id: assetId } });
    if (
      !asset ||
      asset.status === 'ready' ||
      asset.status === 'rejected' ||
      asset.status === 'awaiting_upload'
    )
      return;
    await this.db.mediaAsset.update({ where: { id: assetId }, data: { status: 'processing' } });

    const dir = await mkdtemp(join(tmpdir(), `pikzu-media-${assetId}-`));
    try {
      await this.storage.downloadUpload(asset.originalKey, join(dir, ORIGINAL));
      const probe = await this.probe(dir);
      const verdict = validateClip(probe, asset.kind === 'dispute_clip' ? DISPUTE_CLIP_LIMITS : CLIP_LIMITS);
      if (!verdict.ok) return await this.reject(asset, verdict.reason, probe);

      const sha256 = await hashFile(join(dir, ORIGINAL));
      await this.db.mediaAsset.update({ where: { id: assetId }, data: { sha256 } });
      // Of two identical uploads, the earlier one wins (stable under concurrency).
      const earlier = await this.db.mediaAsset.findFirst({
        where: {
          sha256,
          id: { not: assetId },
          status: { not: 'rejected' },
          createdAt: { lte: asset.createdAt },
        },
        select: { id: true },
      });
      if (earlier) return await this.reject(asset, 'duplicate_clip', probe);

      const meta = {
        durationMs: Math.round(probe.durationSec * 1000),
        width: probe.width,
        height: probe.height,
        codec: probe.videoCodec,
        sizeBytes: probe.sizeBytes,
      };
      if (asset.kind === 'dispute_clip') {
        // Evidence stays private and untouched; staff stream the original via signed URL.
        return await this.finish(asset, { ...meta, status: 'ready' });
      }

      await this.prepareWatermark(dir, asset.ownerUserId);
      const keys: Record<string, string> = {};
      const plan = planRenditions(Math.min(probe.width, probe.height));
      // Encode smallest first so a skipped (would-upscale) rung can point at a finished one.
      for (const step of [...plan].reverse()) {
        if (!step.encode) continue;
        const rendition = RENDITIONS.find((r) => r.name === step.name)!;
        const output = `${rendition.name}.mp4`;
        await run(
          this.config.env.FFMPEG_PATH,
          renditionArgs({
            input: ORIGINAL,
            output,
            rendition,
            hasAudio: probe.hasAudio,
            watermark: true,
            tag: watermarkTag(assetId, asset.ownerUserId, this.config.env.BETTER_AUTH_SECRET),
          }),
          { cwd: dir, timeoutMs: 300_000 },
        );
        // Content-addressed names: re-processing a clip never collides with cached copies
        // (media is served immutable; the app caches by URL).
        keys[rendition.name] = `clips/${assetId}/${rendition.name}-${sha256.slice(0, 10)}.mp4`;
        await this.storage.putMedia(keys[rendition.name]!, join(dir, output), 'video/mp4');
      }
      for (const step of plan) if (!step.encode) keys[step.name] = keys[step.sameAs]!;

      // Longer clips also get adaptive HLS, remuxed from the renditions just made (cheap).
      let hlsKey: string | null = null;
      if (probe.durationSec >= HLS_MIN_SEC) {
        const prefix = `clips/${assetId}/hls-${sha256.slice(0, 10)}`;
        const variants: { name: (typeof RENDITIONS)[number]['name']; playlist: string }[] = [];
        for (const step of plan) {
          if (!step.encode) continue;
          await run(this.config.env.FFMPEG_PATH, hlsVariantArgs(`${step.name}.mp4`, step.name), {
            cwd: dir,
            timeoutMs: 120_000,
          });
          variants.push({ name: step.name, playlist: `${step.name}.m3u8` });
        }
        await writeFile(join(dir, 'master.m3u8'), hlsMaster(variants));
        for (const file of await readdir(dir)) {
          const type = file.endsWith('.m3u8')
            ? 'application/vnd.apple.mpegurl'
            : file.endsWith('.m4s')
              ? 'video/iso.segment'
              : file.endsWith('-init.mp4')
                ? 'video/mp4'
                : null;
          if (type) await this.storage.putMedia(`${prefix}/${file}`, join(dir, file), type);
        }
        hlsKey = `${prefix}/master.m3u8`;
      }

      await run(this.config.env.FFMPEG_PATH, posterArgs(ORIGINAL, 'poster.webp'), { cwd: dir });
      const posterKey = `clips/${assetId}/poster-${sha256.slice(0, 10)}.webp`;
      await this.storage.putMedia(posterKey, join(dir, 'poster.webp'), 'image/webp');

      const rgba = await run(this.config.env.FFMPEG_PATH, blurhashFrameArgs(ORIGINAL), { cwd: dir });
      const blurhash = encode(new Uint8ClampedArray(rgba), BLURHASH_FRAME.width, BLURHASH_FRAME.height, 4, 7);

      await this.finish(asset, {
        ...meta,
        status: 'ready',
        rendition1080Key: keys['1080']!,
        rendition720Key: keys['720']!,
        rendition480Key: keys['480']!,
        rendition240Key: keys['240']!,
        posterKey,
        blurhash,
        hlsKey,
      });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }

  /** Called when the queue gives up after all retries. */
  async markFailed(assetId: string, error: Error): Promise<void> {
    this.logger.error(`media ${assetId} failed permanently: ${error.message}`);
    const asset = await this.db.mediaAsset.findUnique({ where: { id: assetId } });
    if (asset && asset.status !== 'ready' && asset.status !== 'rejected')
      await this.reject(asset, 'processing_failed');
  }

  /**
   * Quality track: popular clips (QUALITY_TRACK_COMPLETES full watches) get an HEVC 720p
   * rendition. Runs from the daily media job, a few clips at a time.
   */
  async qualityTrack(limit = 5): Promise<number> {
    const due = await this.db.mediaAsset.findMany({
      where: {
        status: 'ready',
        renditionHevcKey: null,
        listing: { status: 'active', completionCount: { gte: QUALITY_TRACK_COMPLETES } },
      },
      take: limit,
      select: { id: true, originalKey: true },
    });
    for (const asset of due) {
      const dir = await mkdtemp(join(tmpdir(), `pikzu-hevc-${asset.id}-`));
      try {
        await this.storage.downloadUpload(asset.originalKey, join(dir, ORIGINAL));
        const probe = await this.probe(dir);
        await run(
          this.config.env.FFMPEG_PATH,
          hevcArgs({ input: ORIGINAL, output: '720.hevc.mp4', hasAudio: probe.hasAudio }),
          {
            cwd: dir,
            timeoutMs: 600_000,
          },
        );
        const key = `clips/${asset.id}/720-${Date.now().toString(36)}.hevc.mp4`;
        await this.storage.putMedia(key, join(dir, '720.hevc.mp4'), 'video/mp4');
        await this.db.mediaAsset.update({ where: { id: asset.id }, data: { renditionHevcKey: key } });
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
    return due.length;
  }

  private async probe(dir: string): Promise<ClipProbe> {
    const output = await run(
      this.config.env.FFPROBE_PATH,
      ['-v', 'error', '-print_format', 'json', '-show_format', '-show_streams', ...safeInput(ORIGINAL)],
      { cwd: dir, timeoutMs: 30_000 },
    );
    return parseProbe(JSON.parse(output.toString('utf8')));
  }

  private async prepareWatermark(dir: string, ownerUserId: string): Promise<void> {
    const seller = await this.db.seller.findUnique({
      where: { userId: ownerUserId },
      select: { handle: true },
    });
    const label = `@${seller?.handle ?? 'pikzu'} · ${watermarkDate.format(new Date())}`;
    await writeFile(join(dir, WATERMARK_TEXT_FILE), label, 'utf8');
    await copyFile(this.config.env.WATERMARK_FONT_FILE, join(dir, WATERMARK_FONT_FILE));
  }

  private async reject(asset: MediaAsset, reason: string, probe?: ClipProbe): Promise<void> {
    await this.finish(asset, {
      status: 'rejected',
      rejectReason: reason,
      ...(probe
        ? {
            durationMs: Math.round(probe.durationSec * 1000),
            width: probe.width,
            height: probe.height,
            codec: probe.videoCodec,
          }
        : {}),
    });
  }

  private async finish(asset: MediaAsset, data: Prisma.MediaAssetUpdateInput): Promise<void> {
    await this.db.$transaction(async (tx) => {
      const updated = await tx.mediaAsset.update({ where: { id: asset.id }, data });
      await this.outbox.publish(tx, `media.${updated.status}`, asset.id, {
        assetId: asset.id,
        ownerUserId: asset.ownerUserId,
        kind: asset.kind,
        ...(updated.rejectReason ? { reason: updated.rejectReason } : {}),
      });
    });
  }
}

function hashFile(path: string): Promise<string> {
  return new Promise((resolve, reject) => {
    const hash = createHash('sha256');
    createReadStream(path)
      .on('data', (chunk) => hash.update(chunk))
      .on('error', reject)
      .on('end', () => resolve(hash.digest('hex')));
  });
}
