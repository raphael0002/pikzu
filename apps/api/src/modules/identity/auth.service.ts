import type { IncomingHttpHeaders } from 'node:http';
import { Injectable } from '@nestjs/common';
import { parseRoles } from '@pikzu/contracts';
import { PrismaClient } from '@pikzu/db';
import { fromNodeHeaders } from 'better-auth/node';
import { Redis } from 'ioredis';
import { AppConfig } from '../../platform/config/config.module.js';
import { Mailer } from '../../platform/mail/mailer.js';
import { createAuth, type Auth } from './auth.js';
import type { AuthContext } from './decorators.js';

@Injectable()
export class AuthService {
  readonly auth: Auth;

  constructor(
    config: AppConfig,
    private readonly db: PrismaClient,
    redis: Redis,
    mailer: Mailer,
  ) {
    this.auth = createAuth({ config, db, redis, mailer });
  }

  /**
   * Resolves a cookie or bearer session into the request auth context.
   * Role and ban status are read from Postgres on every request (primary-key lookup):
   * Better Auth caches the user inside the Redis session, and a demoted moderator or a
   * banned user must lose access immediately, not when the session expires.
   */
  async resolve(headers: IncomingHttpHeaders): Promise<AuthContext | null> {
    const result = await this.auth.api.getSession({ headers: fromNodeHeaders(headers) });
    if (!result) return null;
    const { user, session } = result;
    const current = await this.db.user.findUnique({
      where: { id: user.id },
      select: { role: true, banned: true, banExpires: true, deletionRequestedAt: true, deletedAt: true },
    });
    if (!current || current.deletedAt) return null;
    if (current.banned && (!current.banExpires || current.banExpires > new Date())) return null;
    return {
      sessionId: session.id,
      user: {
        id: user.id,
        email: user.email,
        name: user.name,
        emailVerified: user.emailVerified,
        image: user.image ?? null,
        roles: parseRoles(current.role),
        deletionRequestedAt: current.deletionRequestedAt,
      },
    };
  }
}
