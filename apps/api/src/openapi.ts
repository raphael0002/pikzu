/**
 * Writes the OpenAPI document to openapi.json (consumed by the web client types and the
 * Android Ktor client generator). Usage: pnpm --filter @pikzu/api build && pnpm --filter @pikzu/api openapi
 */
import 'reflect-metadata';
import { writeFile } from 'node:fs/promises';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { buildOpenApiDocument } from './app.js';

const app = await NestFactory.create<NestFastifyApplication>(AppModule, new FastifyAdapter(), {
  logger: ['error', 'warn'],
  bodyParser: false,
  abortOnError: false,
});
app.setGlobalPrefix('v1', { exclude: ['healthz', 'readyz'] });
await app.init();
const document = buildOpenApiDocument(app);
await writeFile(new URL('../openapi.json', import.meta.url), JSON.stringify(document, null, 2));
console.warn(`openapi.json: ${Object.keys(document.paths).length} paths`);
await app.close();
