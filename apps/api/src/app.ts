import helmet from '@fastify/helmet';
import rateLimit from '@fastify/rate-limit';
import type { NestFastifyApplication } from '@nestjs/platform-fastify';
import { DocumentBuilder, SwaggerModule, type OpenAPIObject } from '@nestjs/swagger';
import { Redis } from 'ioredis';
import { cleanupOpenApiDoc } from 'nestjs-zod';
import { Logger } from 'nestjs-pino';
import { AuthService } from './modules/identity/auth.service.js';
import { registerAuthRoutes } from './modules/identity/auth-routes.js';
import { AppConfig } from './platform/config/config.module.js';
import { registerLocalStorageRoutes, registerS3MediaRoute } from './platform/storage/local-storage.routes.js';
import { LocalStorageService, S3StorageService, StorageService } from './platform/storage/storage.service.js';

export const API_PREFIX = 'v1';
const LOOPBACK = new Set(['127.0.0.1', '::1', '::ffff:127.0.0.1']);
const UNMETERED = new Set(['/healthz', '/readyz']);

/**
 * Shared by main.ts and the e2e harness so tests exercise the real HTTP stack.
 * The app must be created with `{ bodyParser: false }` — JSON parsing is configured here.
 */
export async function configureApp(app: NestFastifyApplication): Promise<void> {
  const config = app.get(AppConfig);
  const { env } = config;

  app.useLogger(app.get(Logger));
  app.setGlobalPrefix(API_PREFIX, { exclude: ['healthz', 'readyz'] });
  app.enableShutdownHooks();
  app.enableCors({ origin: [env.WEB_URL, env.ADMIN_URL], credentials: true });

  // JSON API: no HTML to protect with CSP (the docs UI is dev-only).
  await app.register(helmet, { contentSecurityPolicy: false });
  await app.register(rateLimit, {
    global: true,
    max: env.RATE_LIMIT_MAX_PER_MINUTE,
    timeWindow: '1 minute',
    redis: app.get(Redis),
    nameSpace: 'rl:',
    allowList: (request) =>
      UNMETERED.has(request.url) || (env.RATE_LIMIT_ALLOW_LOCAL && LOOPBACK.has(request.ip)),
  });

  const fastify = app.getHttpAdapter().getInstance();
  // Clients often send `content-type: application/json` with an empty body (e.g. sign-out).
  // Accept that as "no body" while keeping Fastify's prototype-poisoning-safe parser.
  const parseJson = fastify.getDefaultJsonParser('error', 'error');
  fastify.removeContentTypeParser('application/json');
  fastify.addContentTypeParser('application/json', { parseAs: 'string' }, (request, body, done) => {
    if (body === '') {
      done(null, undefined);
      return;
    }
    parseJson(request, body as string, done);
  });

  registerAuthRoutes(fastify, app.get(AuthService).auth, env.API_PUBLIC_URL);

  const storage = app.get(StorageService);
  if (storage instanceof LocalStorageService) await registerLocalStorageRoutes(fastify, storage);
  if (storage instanceof S3StorageService) registerS3MediaRoute(fastify, storage);

  if (env.OPENAPI_ENABLED) SwaggerModule.setup('docs', app, () => buildOpenApiDocument(app));
}

export function buildOpenApiDocument(app: NestFastifyApplication): OpenAPIObject {
  const document = SwaggerModule.createDocument(
    app,
    new DocumentBuilder()
      .setTitle('Pikzu API')
      .setDescription(
        'Video-first resale marketplace for Nepal. Auth endpoints live under /v1/auth (Better Auth).',
      )
      .setVersion('1')
      .addCookieAuth('pikzu.session_token')
      .addBearerAuth()
      .build(),
  );
  return cleanupOpenApiDoc(document);
}
