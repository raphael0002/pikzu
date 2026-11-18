import { createHmac, timingSafeEqual } from 'node:crypto';
import { createWriteStream } from 'node:fs';
import { copyFile, mkdir, readFile, rename, rm, stat, writeFile } from 'node:fs/promises';
import { dirname, resolve, sep } from 'node:path';
import type { Readable } from 'node:stream';
import { pipeline } from 'node:stream/promises';
import {
  CompleteMultipartUploadCommand,
  CreateBucketCommand,
  CreateMultipartUploadCommand,
  ListPartsCommand,
  UploadPartCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadBucketCommand,
  HeadObjectCommand,
  PutBucketPolicyCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { Injectable, Logger, type OnModuleInit } from '@nestjs/common';
import { AppConfig } from '../config/config.module.js';

/** Long-lived, content-addressed media: cache at the Cloudflare edge for a year. */
export const IMMUTABLE_CACHE = 'public, max-age=31536000, immutable';
const DEFAULT_MAX_UPLOAD_BYTES = 250 * 1024 * 1024;
const KEY_PATTERN = /^(?!.*\.\.)[A-Za-z0-9][A-Za-z0-9/_.-]{0,255}$/;

export function assertKey(key: string): void {
  if (!KEY_PATTERN.test(key)) throw new Error(`invalid storage key "${key}"`);
}

/**
 * Object storage contract. Two areas:
 *  - uploads: private originals, KYC documents, dispute evidence (signed access only)
 *  - media: public renditions/posters served with immutable caching
 * Inject `StorageService`; the driver (R2/S3 or local disk) is chosen from config.
 */
export abstract class StorageService {
  abstract presignUpload(
    key: string,
    contentType: string,
    expiresInSec: number,
    maxBytes?: number,
  ): Promise<string>;
  abstract presignPrivateDownload(key: string, expiresInSec?: number): Promise<string>;
  abstract headUpload(key: string): Promise<{ sizeBytes: number; contentType?: string } | null>;
  abstract downloadUpload(key: string, filePath: string): Promise<void>;
  abstract deleteUpload(key: string): Promise<void>;
  abstract putUpload(key: string, body: Buffer, contentType: string): Promise<void>;
  abstract putMedia(key: string, filePath: string, contentType: string): Promise<void>;
  /**
   * Resumable uploads (S3 multipart). Drivers without multipart return null from
   * startMultipart; clients then fall back to one presigned PUT.
   */
  abstract startMultipart(key: string, contentType: string): Promise<string | null>;
  abstract presignPart(
    key: string,
    uploadId: string,
    partNumber: number,
    expiresInSec: number,
  ): Promise<string>;
  abstract listParts(
    key: string,
    uploadId: string,
  ): Promise<{ partNumber: number; etag: string; sizeBytes: number }[]>;
  abstract completeMultipart(
    key: string,
    uploadId: string,
    parts: { partNumber: number; etag: string }[],
  ): Promise<void>;
  /** Removes a public media object (missing objects are fine). */
  abstract deleteMedia(key: string): Promise<void>;
  abstract publicUrl(key: string): string;
}

/** Cloudflare R2 (production) or any S3 API such as MinIO. */
@Injectable()
export class S3StorageService extends StorageService implements OnModuleInit {
  private readonly logger = new Logger('S3Storage');
  readonly s3: S3Client;
  private readonly uploadsBucket: string;
  private readonly mediaBucket: string;

  constructor(private readonly config: AppConfig) {
    super();
    const { env } = config;
    this.s3 = new S3Client({
      endpoint: env.S3_ENDPOINT!,
      region: env.S3_REGION,
      forcePathStyle: env.S3_FORCE_PATH_STYLE,
      credentials: { accessKeyId: env.S3_ACCESS_KEY_ID!, secretAccessKey: env.S3_SECRET_ACCESS_KEY! },
    });
    this.uploadsBucket = env.S3_UPLOADS_BUCKET;
    this.mediaBucket = env.S3_MEDIA_BUCKET;
  }

  /** Local/dev convenience only. R2 buckets and public access are provisioned in Cloudflare. */
  async onModuleInit(): Promise<void> {
    if (!this.config.env.STORAGE_AUTO_CREATE_BUCKETS) return;
    for (const bucket of [this.uploadsBucket, this.mediaBucket]) {
      const exists = await this.s3.send(new HeadBucketCommand({ Bucket: bucket })).then(
        () => true,
        () => false,
      );
      if (!exists) await this.s3.send(new CreateBucketCommand({ Bucket: bucket }));
    }
    await this.s3.send(
      new PutBucketPolicyCommand({
        Bucket: this.mediaBucket,
        Policy: JSON.stringify({
          Version: '2012-10-17',
          Statement: [
            {
              Effect: 'Allow',
              Principal: '*',
              Action: ['s3:GetObject'],
              Resource: [`arn:aws:s3:::${this.mediaBucket}/*`],
            },
          ],
        }),
      }),
    );
    this.logger.log(`buckets ready: ${this.uploadsBucket}, ${this.mediaBucket}`);
  }

  presignUpload(key: string, contentType: string, expiresInSec: number): Promise<string> {
    assertKey(key);
    return getSignedUrl(
      this.s3,
      new PutObjectCommand({ Bucket: this.uploadsBucket, Key: key, ContentType: contentType }),
      { expiresIn: expiresInSec, signableHeaders: new Set(['content-type']) },
    );
  }

  presignPrivateDownload(key: string, expiresInSec = 600): Promise<string> {
    return getSignedUrl(this.s3, new GetObjectCommand({ Bucket: this.uploadsBucket, Key: key }), {
      expiresIn: expiresInSec,
    });
  }

  async headUpload(key: string): Promise<{ sizeBytes: number; contentType?: string } | null> {
    try {
      const head = await this.s3.send(new HeadObjectCommand({ Bucket: this.uploadsBucket, Key: key }));
      return {
        sizeBytes: head.ContentLength ?? 0,
        ...(head.ContentType ? { contentType: head.ContentType } : {}),
      };
    } catch (error) {
      if ((error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode === 404)
        return null;
      throw error;
    }
  }

  async downloadUpload(key: string, filePath: string): Promise<void> {
    const object = await this.s3.send(new GetObjectCommand({ Bucket: this.uploadsBucket, Key: key }));
    if (!object.Body) throw new Error(`empty object ${key}`);
    await pipeline(object.Body as Readable, createWriteStream(filePath));
  }

  async deleteUpload(key: string): Promise<void> {
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.uploadsBucket, Key: key }));
  }

  async putUpload(key: string, body: Buffer, contentType: string): Promise<void> {
    assertKey(key);
    await this.s3.send(
      new PutObjectCommand({ Bucket: this.uploadsBucket, Key: key, Body: body, ContentType: contentType }),
    );
  }

  async deleteMedia(key: string): Promise<void> {
    assertKey(key);
    await this.s3.send(new DeleteObjectCommand({ Bucket: this.mediaBucket, Key: key }));
  }

  async startMultipart(key: string, contentType: string): Promise<string | null> {
    assertKey(key);
    const out = await this.s3.send(
      new CreateMultipartUploadCommand({ Bucket: this.uploadsBucket, Key: key, ContentType: contentType }),
    );
    return out.UploadId ?? null;
  }

  presignPart(key: string, uploadId: string, partNumber: number, expiresInSec: number): Promise<string> {
    assertKey(key);
    return getSignedUrl(
      this.s3,
      new UploadPartCommand({
        Bucket: this.uploadsBucket,
        Key: key,
        UploadId: uploadId,
        PartNumber: partNumber,
      }),
      { expiresIn: expiresInSec },
    );
  }

  async listParts(key: string, uploadId: string) {
    const out = await this.s3.send(
      new ListPartsCommand({ Bucket: this.uploadsBucket, Key: key, UploadId: uploadId }),
    );
    return (out.Parts ?? []).map((p) => ({
      partNumber: p.PartNumber!,
      etag: p.ETag!,
      sizeBytes: p.Size ?? 0,
    }));
  }

  async completeMultipart(key: string, uploadId: string, parts: { partNumber: number; etag: string }[]) {
    await this.s3.send(
      new CompleteMultipartUploadCommand({
        Bucket: this.uploadsBucket,
        Key: key,
        UploadId: uploadId,
        MultipartUpload: { Parts: parts.map((p) => ({ PartNumber: p.partNumber, ETag: p.etag })) },
      }),
    );
  }

  async putMedia(key: string, filePath: string, contentType: string): Promise<void> {
    assertKey(key);
    await this.s3.send(
      new PutObjectCommand({
        Bucket: this.mediaBucket,
        Key: key,
        Body: await readFile(filePath),
        ContentType: contentType,
        CacheControl: IMMUTABLE_CACHE,
      }),
    );
  }

  publicUrl(key: string): string {
    return `${this.config.env.MEDIA_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}`;
  }

  /** Reads public media (optionally a byte range) for the API media proxy; null if missing. */
  async getMedia(key: string, range?: string) {
    assertKey(key);
    try {
      const out = await this.s3.send(
        new GetObjectCommand({ Bucket: this.mediaBucket, Key: key, Range: range }),
      );
      return {
        body: out.Body as Readable,
        contentType: out.ContentType ?? 'application/octet-stream',
        contentLength: out.ContentLength,
        contentRange: out.ContentRange,
        etag: out.ETag,
      };
    } catch (error) {
      const status = (error as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
      if (status === 404 || (error as Error).name === 'NoSuchKey') return null;
      throw error;
    }
  }
}

interface SignedClaims {
  /** action */
  a: 'put' | 'get';
  k: string;
  ct?: string;
  max?: number;
  exp: number;
}

/**
 * Development storage on local disk. The API accepts uploads at signed URLs and serves
 * media itself (see local-storage.routes.ts), mimicking R2 presigned URLs so clients
 * behave identically. Refuses to start in production.
 */
@Injectable()
export class LocalStorageService extends StorageService {
  readonly root: string;
  private readonly secret: Buffer;

  constructor(private readonly config: AppConfig) {
    super();
    this.root = resolve(config.env.STORAGE_LOCAL_DIR);
    this.secret = createHmac('sha256', config.env.BETTER_AUTH_SECRET).update('pikzu:local-storage').digest();
  }

  /** Absolute path for an area/key, guaranteed to stay inside the area directory. */
  pathFor(area: 'uploads' | 'media', key: string): string {
    assertKey(key);
    const base = resolve(this.root, area);
    const full = resolve(base, key);
    if (!full.startsWith(base + sep)) throw new Error('path escapes storage root');
    return full;
  }

  sign(claims: SignedClaims): string {
    const payload = Buffer.from(JSON.stringify(claims)).toString('base64url');
    const mac = createHmac('sha256', this.secret).update(payload).digest('base64url');
    return `${payload}.${mac}`;
  }

  verify(token: string, action: SignedClaims['a']): SignedClaims | null {
    const [payload, mac] = token.split('.');
    if (!payload || !mac) return null;
    // Compare the canonical encoding: base64url's trailing padding bits would otherwise let
    // several spellings of one MAC verify.
    const expected = Buffer.from(createHmac('sha256', this.secret).update(payload).digest('base64url'));
    const given = Buffer.from(mac);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
    try {
      const claims = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SignedClaims;
      if (claims.a !== action || claims.exp < Date.now()) return null;
      assertKey(claims.k);
      return claims;
    } catch {
      return null;
    }
  }

  private base(): string {
    return `${this.config.env.API_PUBLIC_URL.replace(/\/$/, '')}/v1/storage`;
  }

  async presignUpload(
    key: string,
    contentType: string,
    expiresInSec: number,
    maxBytes = DEFAULT_MAX_UPLOAD_BYTES,
  ) {
    assertKey(key);
    return `${this.base()}/upload?t=${this.sign({ a: 'put', k: key, ct: contentType, max: maxBytes, exp: Date.now() + expiresInSec * 1000 })}`;
  }

  async presignPrivateDownload(key: string, expiresInSec = 600) {
    assertKey(key);
    return `${this.base()}/private?t=${this.sign({ a: 'get', k: key, exp: Date.now() + expiresInSec * 1000 })}`;
  }

  async headUpload(key: string) {
    try {
      const info = await stat(this.pathFor('uploads', key));
      return { sizeBytes: info.size };
    } catch {
      return null;
    }
  }

  async downloadUpload(key: string, filePath: string) {
    await copyFile(this.pathFor('uploads', key), filePath);
  }

  async deleteUpload(key: string) {
    await rm(this.pathFor('uploads', key), { force: true });
  }

  async putUpload(key: string, body: Buffer) {
    await this.write(this.pathFor('uploads', key), body);
  }

  async putMedia(key: string, filePath: string) {
    await this.write(this.pathFor('media', key), await readFile(filePath));
  }

  async deleteMedia(key: string) {
    await rm(this.pathFor('media', key), { force: true });
  }

  // ponytail: the local dev driver has no multipart; clients fall back to one PUT.
  async startMultipart(): Promise<string | null> {
    return null;
  }

  presignPart(): Promise<string> {
    throw new Error('multipart not supported by the local driver');
  }

  async listParts() {
    return [];
  }

  async completeMultipart(): Promise<void> {
    throw new Error('multipart not supported by the local driver');
  }

  publicUrl(key: string): string {
    return `${this.config.env.MEDIA_PUBLIC_BASE_URL.replace(/\/$/, '')}/${key}`;
  }

  /** Streams an upload body to disk atomically, enforcing the signed size limit. */
  async receive(key: string, body: Readable, maxBytes: number): Promise<number> {
    const target = this.pathFor('uploads', key);
    await mkdir(dirname(target), { recursive: true });
    const temp = `${target}.part-${process.pid}-${Date.now()}`;
    let size = 0;
    body.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > maxBytes) body.destroy(new Error('PAYLOAD_TOO_LARGE'));
    });
    try {
      await pipeline(body, createWriteStream(temp));
      await rename(temp, target);
      return size;
    } catch (error) {
      await rm(temp, { force: true });
      throw error;
    }
  }

  private async write(path: string, body: Buffer) {
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
  }
}

export const storageProvider = {
  provide: StorageService,
  inject: [AppConfig],
  useFactory: (config: AppConfig): StorageService =>
    config.env.STORAGE_DRIVER === 's3' ? new S3StorageService(config) : new LocalStorageService(config),
};
