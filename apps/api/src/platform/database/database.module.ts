import { Global, Module, type OnApplicationShutdown } from '@nestjs/common';
import { PrismaClient, createPrismaClient } from '@pikzu/db';
import { Redis } from 'ioredis';
import { AppConfig } from '../config/config.module.js';

/**
 * Infrastructure clients, injected by class token:
 *   constructor(private readonly db: PrismaClient, private readonly redis: Redis) {}
 */
@Global()
@Module({
  providers: [
    {
      provide: PrismaClient,
      inject: [AppConfig],
      useFactory: (config: AppConfig) =>
        createPrismaClient({ url: config.env.DATABASE_URL, maxConnections: config.env.DATABASE_POOL_MAX }),
    },
    {
      provide: Redis,
      inject: [AppConfig],
      useFactory: (config: AppConfig) => new Redis(config.env.REDIS_URL, { maxRetriesPerRequest: 3 }),
    },
  ],
  exports: [PrismaClient, Redis],
})
export class DatabaseModule implements OnApplicationShutdown {
  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
  ) {}

  async onApplicationShutdown(): Promise<void> {
    await Promise.allSettled([this.db.$disconnect(), this.redis.quit()]);
  }
}
