import { createReadStream } from 'node:fs';
import { mkdir, stat } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import type { Readable } from 'node:stream';
import fastifyStatic from '@fastify/static';
import type { FastifyInstance } from 'fastify';
import { IMMUTABLE_CACHE, type LocalStorageService, type S3StorageService } from './storage.service.js';

const UPLOAD_TYPES = [
  'video/mp4',
  'video/quicktime',
  'image/jpeg',
  'image/png',
  'image/webp',
  'application/pdf',
];
const MIME: Record<string, string> = {
  '.mp4': 'video/mp4',
  '.mov': 'video/quicktime',
  '.jpg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
};

/**
 * Development-only storage endpoints (STORAGE_DRIVER=local), mirroring R2:
 *  PUT  /v1/storage/upload?t=…      signed upload (like a presigned PUT)
 *  GET  /v1/storage/media/*         public media with Range + immutable caching
 *  GET  /v1/storage/private?t=…     signed, short-lived private download
 */
export async function registerLocalStorageRoutes(fastify: FastifyInstance, storage: LocalStorageService) {
  const mediaRoot = resolve(storage.root, 'media');
  await mkdir(mediaRoot, { recursive: true });

  await fastify.register(async (scope) => {
    // Raw bodies for upload content types, scoped to this plugin only.
    scope.addContentTypeParser(UPLOAD_TYPES, (_request, payload, done) => done(null, payload));

    scope.put<{ Querystring: { t?: string } }>('/v1/storage/upload', async (request, reply) => {
      const claims = storage.verify(request.query.t ?? '', 'put');
      const contentType = (request.headers['content-type'] ?? '').split(';')[0]!.trim();
      if (!claims || claims.ct !== contentType)
        return reply.status(403).send({ title: 'Forbidden', status: 403 });
      try {
        await storage.receive(claims.k, request.body as Readable, claims.max ?? 0);
      } catch (error) {
        const tooLarge = (error as Error).message === 'PAYLOAD_TOO_LARGE';
        return reply
          .status(tooLarge ? 413 : 400)
          .send({ title: tooLarge ? 'Payload Too Large' : 'Bad Request' });
      }
      return reply.status(200).send();
    });

    scope.get<{ Querystring: { t?: string } }>('/v1/storage/private', async (request, reply) => {
      const claims = storage.verify(request.query.t ?? '', 'get');
      if (!claims) return reply.status(403).send({ title: 'Forbidden', status: 403 });
      const path = storage.pathFor('uploads', claims.k);
      const info = await stat(path).catch(() => null);
      if (!info) return reply.status(404).send({ title: 'Not Found', status: 404 });
      return reply
        .header('content-type', MIME[extname(path)] ?? 'application/octet-stream')
        .header('content-length', info.size)
        .header('cache-control', 'private, no-store')
        .send(createReadStream(path));
    });

    // Public media: Range requests, ETag and a year of immutable caching, like the CDN.
    await scope.register(fastifyStatic, {
      root: mediaRoot,
      prefix: '/v1/storage/media/',
      decorateReply: false,
      index: false,
      list: false,
      dotfiles: 'deny',
      cacheControl: false,
      setHeaders: (res) => {
        res.header('cache-control', IMMUTABLE_CACHE);
        // Media is embedded cross-origin (admin console, previews); helmet defaults to same-origin.
        res.header('cross-origin-resource-policy', 'cross-origin');
      },
    });
  });
}

/**
 * Clip renditions, posters and HLS (one hashed sub-folder deep): the only objects the public
 * proxy will read. No dots in names except the extension, so no traversal.
 */
const PUBLIC_MEDIA_KEY = /^clips\/[0-9a-f-]{36}\/(hls-[0-9a-f]{10}\/)?[a-z0-9-]+\.(mp4|webp|jpg|m3u8|m4s)$/;
const RANGE = /^bytes=\d*-\d*$/;

/**
 * R2/S3 without a public bucket domain: GET /v1/storage/media/* streams clip media from the
 * private bucket, passing Range through (scrubbing, preload) with a year of immutable caching.
 * Only clip renditions/posters are readable; originals and evidence never are.
 * ponytail: media egress goes through the API; point MEDIA_PUBLIC_BASE_URL at an R2 custom
 * domain (a CDN) once there is one and this route simply stops being used.
 */
export function registerS3MediaRoute(fastify: FastifyInstance, storage: S3StorageService) {
  fastify.get<{ Params: { '*': string } }>('/v1/storage/media/*', async (request, reply) => {
    const key = request.params['*'];
    if (!PUBLIC_MEDIA_KEY.test(key)) return reply.status(404).send({ title: 'Not Found', status: 404 });
    const rangeHeader = request.headers.range;
    const range = rangeHeader && RANGE.test(rangeHeader) ? rangeHeader : undefined;
    const media = await storage.getMedia(key, range);
    if (!media) return reply.status(404).send({ title: 'Not Found', status: 404 });
    reply
      .status(media.contentRange ? 206 : 200)
      .header('content-type', media.contentType)
      .header('accept-ranges', 'bytes')
      .header('cache-control', IMMUTABLE_CACHE)
      .header('cross-origin-resource-policy', 'cross-origin');
    if (media.contentLength !== undefined) reply.header('content-length', media.contentLength);
    if (media.contentRange) reply.header('content-range', media.contentRange);
    if (media.etag) reply.header('etag', media.etag);
    return reply.send(media.body);
  });
}
