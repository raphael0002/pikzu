import { Controller, Get, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { PrismaClient } from '@pikzu/db';
import type { FastifyReply } from 'fastify';
import { Redis } from 'ioredis';
import { Public } from '../../modules/identity/decorators.js';

@ApiExcludeController()
@Public()
@Controller()
export class HealthController {
  constructor(
    private readonly db: PrismaClient,
    private readonly redis: Redis,
  ) {}

  /** Liveness: the process is up. */
  @Get('healthz')
  live() {
    return { status: 'ok' };
  }

  /** Readiness: dependencies answer. Load balancers stop routing on 503. */
  @Get('readyz')
  async ready(@Res({ passthrough: true }) reply: FastifyReply) {
    const [database, redis] = await Promise.all([
      this.db.$queryRaw`SELECT 1`.then(
        () => 'ok' as const,
        () => 'down' as const,
      ),
      this.redis.ping().then(
        () => 'ok' as const,
        () => 'down' as const,
      ),
    ]);
    const ok = database === 'ok' && redis === 'ok';
    if (!ok) void reply.status(503);
    return { status: ok ? 'ok' : 'degraded', checks: { database, redis } };
  }
}
