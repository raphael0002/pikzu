import 'reflect-metadata';
import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { FastifyAdapter, type NestFastifyApplication } from '@nestjs/platform-fastify';
import { AppModule } from './app.module.js';
import { configureApp } from './app.js';
import { loadEnv } from './platform/config/env.js';

async function bootstrap(): Promise<void> {
  const env = loadEnv();
  const app = await NestFactory.create<NestFastifyApplication>(
    AppModule,
    new FastifyAdapter({
      // A hop count trusts only that many proxies (the rightmost X-Forwarded-For entries).
      trustProxy:
        typeof env.TRUST_PROXY === 'number'
          ? (_address: string, hop: number) => hop < (env.TRUST_PROXY as number)
          : env.TRUST_PROXY,
      bodyLimit: 1024 * 1024,
      requestIdHeader: 'x-request-id',
      genReqId: () => randomUUID(),
    }),
    { bufferLogs: true, bodyParser: false },
  );
  await configureApp(app);
  await app.listen(env.PORT, '0.0.0.0');
}

void bootstrap();
