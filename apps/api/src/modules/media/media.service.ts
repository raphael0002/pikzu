import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { InjectQueue } from '@nestjs/bullmq';
import {
  ConflictException,
  ForbiddenException,
  HttpException,
  HttpStatus,
  Injectable,
  NotFoundException,
  UnauthorizedException,
  UnprocessableEntityException,
} from '@nestjs/common';
import { PrismaClient, type MediaAsset } from '@pikzu/db';
import { Queue } from 'bullmq';
import { AppConfig } from '../../platform/config/config.module.js';
import { QUEUE } from '../../platform/queue/queues.js';
import { StorageService } from '../../platform/storage/storage.service.js';
import type { AuthUser } from '../identity/decorators.js';
import type { CreateUploadDto } from './media.dto.js';
import { CLIP_LIMITS, DISPUTE_CLIP_LIMITS } from './video-rules.js';

const UPLOAD_URL_TTL_SEC = 60 * 60;
const MAX_PENDING_UPLOADS_PER_DAY = 40;

export interface MediaJob {
  assetId: string;
}

/** Multipart part size: S3's 5 MiB minimum, so a 30 s clip is a handful of parts. */
const PART_SIZE = 5 * 1024 * 1024;

@Injectable()
export class MediaService {
  constructor(
    private readonly db: PrismaClient,
    private readonly storage: StorageService,
    private readonly config: AppConfig,
    @InjectQueue(QUEUE.media) private readonly queue: Queue<MediaJob>,
  ) {}

  /**
   * Starts an upload session: issues the proof code the recorder shows on screen and a
   * presigned PUT URL. The phone uploads directly to storage (never through the API).
   */
  async createUpload(user: AuthUser, dto: CreateUploadDto) {
    // Pre-check: a clip already on Pikzu (by content hash) is refused before any upload.
    if (dto.sha256) {
      const reused = await this.db.mediaAsset.count({
        where: { sha256: dto.sha256.toLowerCase(), status: { in: ['uploaded', 'processing', 'ready'] } },
      });
      if (reused)
        throw new ConflictException({
          message: 'This video is already on Pikzu. Record a new one.',
          code: 'CLIP_REUSED',
        });
    }
    if (dto.kind === 'listing_clip') {
      const seller = await this.db.seller.findUnique({
        where: { userId: user.id },
        select: { suspendedAt: true },
      });
      if (!seller)
        throw new ForbiddenException({
          message: 'Create a seller profile first',
          code: 'SELLER_PROFILE_REQUIRED',
        });
      if (seller.suspendedAt)
        throw new ForbiddenException({ message: 'Seller account suspended', code: 'SELLER_SUSPENDED' });
    }
    const recent = await this.db.mediaAsset.count({
      where: { ownerUserId: user.id, createdAt: { gte: new Date(Date.now() - 86_400_000) } },
    });
    if (recent >= MAX_PENDING_UPLOADS_PER_DAY) {
      throw new HttpException(
        { message: 'Daily upload limit reached', code: 'UPLOAD_LIMIT' },
        HttpStatus.TOO_MANY_REQUESTS,
      );
    }

    const id = randomUUID();
    const extension = dto.contentType === 'video/quicktime' ? 'mov' : 'mp4';
    const asset = await this.db.mediaAsset.create({
      data: {
        id,
        ownerUserId: user.id,
        kind: dto.kind,
        proofCode: String(randomInt(0, 10_000)).padStart(4, '0'),
        originalKey: `originals/${user.id}/${id}.${extension}`,
      },
    });
    return {
      assetId: asset.id,
      proofCode: asset.proofCode,
      ...(await this.uploadTarget(asset, dto.contentType)),
    };
  }

  async refreshUploadUrl(user: AuthUser, assetId: string, contentType: string) {
    const asset = await this.owned(user, assetId);
    if (asset.status !== 'awaiting_upload')
      throw new ConflictException({ message: 'Upload already received', code: 'UPLOAD_DONE' });
    return this.uploadTarget(asset, contentType);
  }

  /**
   * Resumable upload: opens (or resumes) a multipart upload and lists the parts already
   * stored, so an interrupted upload continues where it stopped. uploadId null = this storage
   * has no multipart; use the single PUT URL instead.
   */
  async startResumable(user: AuthUser, assetId: string) {
    const asset = await this.owned(user, assetId);
    if (asset.status !== 'awaiting_upload')
      throw new ConflictException({ message: 'Upload already received', code: 'UPLOAD_DONE' });
    let uploadId = asset.multipartUploadId;
    if (!uploadId) {
      uploadId = await this.storage.startMultipart(asset.originalKey, 'video/mp4');
      if (!uploadId) return { uploadId: null, partSize: PART_SIZE, parts: [] };
      await this.db.mediaAsset.update({ where: { id: asset.id }, data: { multipartUploadId: uploadId } });
    }
    const parts = await this.storage.listParts(asset.originalKey, uploadId);
    return {
      uploadId,
      partSize: PART_SIZE,
      parts: parts.map((p) => ({ partNumber: p.partNumber, sizeBytes: p.sizeBytes })),
    };
  }

  async partUrls(user: AuthUser, assetId: string, partNumbers: number[]) {
    const asset = await this.owned(user, assetId);
    if (!asset.multipartUploadId)
      throw new ConflictException({ message: 'Start the upload first', code: 'UPLOAD_NOT_STARTED' });
    const maxParts = Math.ceil(
      (asset.kind === 'dispute_clip' ? DISPUTE_CLIP_LIMITS : CLIP_LIMITS).maxBytes / PART_SIZE,
    );
    if (partNumbers.some((n) => n > maxParts))
      throw new UnprocessableEntityException({
        message: 'Too many parts for this clip',
        code: 'UPLOAD_TOO_LARGE',
      });
    return {
      urls: await Promise.all(
        partNumbers.map(async (partNumber) => ({
          partNumber,
          url: await this.storage.presignPart(
            asset.originalKey,
            asset.multipartUploadId!,
            partNumber,
            UPLOAD_URL_TTL_SEC,
          ),
        })),
      ),
    };
  }

  /** Assembles the stored parts (as storage lists them, not as the client claims), then completes. */
  async completeResumable(user: AuthUser, assetId: string) {
    const asset = await this.owned(user, assetId);
    if (asset.status !== 'awaiting_upload') return this.present(asset);
    if (!asset.multipartUploadId)
      throw new ConflictException({ message: 'Start the upload first', code: 'UPLOAD_NOT_STARTED' });
    const parts = await this.storage.listParts(asset.originalKey, asset.multipartUploadId);
    if (!parts.length)
      throw new ConflictException({ message: 'No parts uploaded yet', code: 'UPLOAD_MISSING' });
    const sorted = [...parts].sort((a, b) => a.partNumber - b.partNumber);
    if (sorted.some((p, i) => p.partNumber !== i + 1))
      throw new ConflictException({ message: 'Some parts are missing', code: 'UPLOAD_INCOMPLETE' });
    await this.storage.completeMultipart(asset.originalKey, asset.multipartUploadId, sorted);
    const done = await this.db.mediaAsset.update({
      where: { id: asset.id },
      data: { multipartUploadId: null },
    });
    return this.markUploaded(done);
  }

  /** Called by the app after its PUT succeeds. Idempotent. */
  async complete(user: AuthUser, assetId: string) {
    return this.markUploaded(await this.owned(user, assetId));
  }

  /** Storage event notification (R2 queue consumer / MinIO webhook). Idempotent. */
  async handleStorageEvent(secret: string | undefined, key: string | undefined) {
    const expected = this.config.env.STORAGE_WEBHOOK_SECRET;
    if (!expected || !secret || !safeEqual(secret, expected)) throw new UnauthorizedException();
    if (!key) return { accepted: false };
    const asset = await this.db.mediaAsset.findUnique({ where: { originalKey: key } });
    if (!asset) return { accepted: false };
    await this.markUploaded(asset);
    return { accepted: true };
  }

  async status(user: AuthUser, assetId: string) {
    return this.present(await this.owned(user, assetId));
  }

  present(asset: MediaAsset) {
    const url = (key: string | null) => (key ? this.storage.publicUrl(key) : null);
    return {
      id: asset.id,
      kind: asset.kind,
      status: asset.status,
      proofCode: asset.proofCode,
      rejectReason: asset.rejectReason,
      durationMs: asset.durationMs,
      blurhash: asset.blurhash,
      urls: {
        r1080: url(asset.rendition1080Key),
        r720: url(asset.rendition720Key),
        r480: url(asset.rendition480Key),
        r240: url(asset.rendition240Key),
        hls: url(asset.hlsKey),
        poster: url(asset.posterKey),
      },
    };
  }

  private async markUploaded(asset: MediaAsset) {
    if (asset.status !== 'awaiting_upload') return this.present(asset);

    const head = await this.storage.headUpload(asset.originalKey);
    if (!head)
      throw new ConflictException({ message: 'Upload not found in storage yet', code: 'UPLOAD_MISSING' });

    const limits = asset.kind === 'dispute_clip' ? DISPUTE_CLIP_LIMITS : CLIP_LIMITS;
    if (head.sizeBytes > limits.maxBytes) {
      await this.storage.deleteUpload(asset.originalKey);
      const rejected = await this.db.mediaAsset.update({
        where: { id: asset.id },
        data: { status: 'rejected', rejectReason: 'file_too_large', sizeBytes: head.sizeBytes },
      });
      return this.present(rejected);
    }

    // Conditional update: only one caller (app or storage event) wins the transition.
    const { count } = await this.db.mediaAsset.updateMany({
      where: { id: asset.id, status: 'awaiting_upload' },
      data: { status: 'uploaded', sizeBytes: head.sizeBytes },
    });
    if (count === 1) await this.queue.add('process', { assetId: asset.id }, { jobId: asset.id, attempts: 3 });
    return this.present(await this.db.mediaAsset.findUniqueOrThrow({ where: { id: asset.id } }));
  }

  private async uploadTarget(asset: MediaAsset, contentType: string) {
    return {
      method: 'PUT' as const,
      uploadUrl: await this.storage.presignUpload(
        asset.originalKey,
        contentType,
        UPLOAD_URL_TTL_SEC,
        (asset.kind === 'dispute_clip' ? DISPUTE_CLIP_LIMITS : CLIP_LIMITS).maxBytes,
      ),
      headers: { 'content-type': contentType },
      expiresAt: new Date(Date.now() + UPLOAD_URL_TTL_SEC * 1000).toISOString(),
    };
  }

  private async owned(user: AuthUser, assetId: string): Promise<MediaAsset> {
    const asset = await this.db.mediaAsset.findFirst({ where: { id: assetId, ownerUserId: user.id } });
    if (!asset) throw new NotFoundException();
    return asset;
  }
}

function safeEqual(a: string, b: string): boolean {
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}
