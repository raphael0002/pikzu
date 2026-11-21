import { randomUUID } from 'node:crypto';
import type { PrismaClient } from '@pikzu/db';
import { betterAuth } from 'better-auth';
import { prismaAdapter } from 'better-auth/adapters/prisma';
import { APIError } from 'better-auth/api';
import { emailOTP, admin, bearer, haveIBeenPwned } from 'better-auth/plugins';
import type { Redis } from 'ioredis';
import type { AppConfig } from '../../platform/config/config.module.js';
import type { Mailer } from '../../platform/mail/mailer.js';
import { otpEmail, resetPasswordMessage } from '../../platform/mail/templates.js';

export const AUTH_BASE_PATH = '/v1/auth';
/** Header the API sets from Fastify's proxy-aware `request.ip`; never trusted from clients. */
export const CLIENT_IP_HEADER = 'x-pikzu-client-ip';

const INCREMENT_WITH_TTL = `
local value = redis.call('INCR', KEYS[1])
if value == 1 then redis.call('EXPIRE', KEYS[1], ARGV[1]) end
return value`;

interface AuthDeps {
  config: AppConfig;
  db: PrismaClient;
  redis: Redis;
  mailer: Mailer;
}

/**
 * Better Auth: email + password (verified) and Google sign-in.
 * Web/admin use HttpOnly cookie sessions; Android uses the bearer plugin.
 * Sessions are cached in Redis (secondary storage) and persisted in Postgres for audit.
 */
export function createAuth({ config, db, redis, mailer }: AuthDeps) {
  const env = config.env;
  const google =
    env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET
      ? {
          google: {
            // The first id runs the website's redirect sign-in; the others are only accepted as
            // ID-token audiences (the app's Credential Manager tokens).
            clientId: [
              env.GOOGLE_CLIENT_ID,
              ...(env.GOOGLE_ID_TOKEN_AUDIENCES ?? '')
                .split(',')
                .map((id) => id.trim())
                .filter((id) => id && id !== env.GOOGLE_CLIENT_ID),
            ],
            clientSecret: env.GOOGLE_CLIENT_SECRET,
            prompt: 'select_account' as const,
          },
        }
      : {};

  return betterAuth({
    appName: 'Pikzu',
    baseURL: env.API_PUBLIC_URL,
    basePath: AUTH_BASE_PATH,
    secret: env.BETTER_AUTH_SECRET,
    trustedOrigins: [env.WEB_URL, env.ADMIN_URL],
    database: prismaAdapter(db, { provider: 'postgresql' }),
    secondaryStorage: {
      get: (key) => redis.get(`auth:${key}`),
      set: async (key, value, ttl) => {
        if (ttl) await redis.set(`auth:${key}`, value, 'EX', ttl);
        else await redis.set(`auth:${key}`, value);
      },
      delete: async (key) => {
        await redis.del(`auth:${key}`);
      },
      getAndDelete: (key) => redis.getdel(`auth:${key}`),
      // Atomic counter for distributed rate limiting; TTL only set when the key is created.
      increment: async (key, ttl) =>
        Number(await redis.eval(INCREMENT_WITH_TTL, 1, `auth:${key}`, String(ttl))),
    },
    emailAndPassword: {
      enabled: true,
      requireEmailVerification: true,
      minPasswordLength: 10,
      maxPasswordLength: 128,
      revokeSessionsOnPasswordReset: true,
      resetPasswordTokenExpiresIn: 60 * 60,
      sendResetPassword: async ({ user, url }) => {
        await mailer.send(resetPasswordMessage(user.email, url));
      },
    },
    // Email verification by a 6-digit code (emailOTP below replaces the link email).
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      autoSignInAfterVerification: true,
    },
    socialProviders: google,
    account: { accountLinking: { enabled: true, trustedProviders: ['google'] } },
    session: {
      expiresIn: 60 * 60 * 24 * 30,
      updateAge: 60 * 60 * 24,
      storeSessionInDatabase: true,
      // No signed cookie cache: every request checks Redis, so sign-out, password reset
      // and bans revoke a stolen cookie immediately instead of after the cache TTL.
      cookieCache: { enabled: false },
    },
    rateLimit: {
      // Off only for local development with RATE_LIMIT_ALLOW_LOCAL (refused in production).
      enabled: !env.RATE_LIMIT_ALLOW_LOCAL,
      storage: 'secondary-storage',
      window: 60,
      max: 100,
      customRules: {
        '/sign-in/email': { window: 60, max: 5 },
        '/sign-up/email': { window: 60, max: 5 },
        '/request-password-reset': { window: 300, max: 3 },
        '/send-verification-email': { window: 300, max: 3 },
        '/email-otp/send-verification-otp': { window: 300, max: 3 },
        '/email-otp/request-password-reset': { window: 300, max: 3 },
        '/email-otp/verify-email': { window: 300, max: 10 },
        '/email-otp/reset-password': { window: 300, max: 10 },
        '/change-password': { window: 300, max: 5 },
      },
    },
    advanced: {
      cookiePrefix: 'pikzu',
      useSecureCookies: config.isProduction,
      ipAddress: { ipAddressHeaders: [CLIENT_IP_HEADER] },
      database: { generateId: () => randomUUID() },
    },
    databaseHooks: {
      user: {
        create: {
          // Admin switch (platform_settings "signups"): pauses new accounts, email and Google alike.
          before: async () => {
            const row = await db.platformSetting.findUnique({ where: { key: 'signups' } });
            if (row?.value === false) {
              throw new APIError('FORBIDDEN', {
                message: 'New sign-ups are paused for a short while. Please try again later.',
                code: 'SERVICE_PAUSED',
              });
            }
          },
          after: async (user) => {
            await db.buyerProfile.upsert({
              where: { userId: user.id },
              create: { userId: user.id },
              update: {},
            });
          },
        },
      },
    },
    // Codes only verify an email or reset a password; they never replace the password, and the
    // deprecated alias of the reset route is off.
    // Better Auth's own admin routes are off: staff use the audited /v1/admin API instead.
    disabledPaths: [
      '/sign-in/email-otp',
      '/forget-password/email-otp',
      '/admin/set-role',
      '/admin/create-user',
      '/admin/update-user',
      '/admin/list-users',
      '/admin/ban-user',
      '/admin/unban-user',
      '/admin/impersonate-user',
      '/admin/stop-impersonating',
      '/admin/remove-user',
      '/admin/set-user-password',
      '/admin/revoke-user-session',
      '/admin/revoke-user-sessions',
      '/admin/list-user-sessions',
      '/admin/has-permission',
    ],
    plugins: [
      admin({ defaultRole: 'user', adminRoles: ['admin'] }),
      bearer(),
      emailOTP({
        otpLength: 6,
        expiresIn: 10 * 60,
        allowedAttempts: 5,
        storeOTP: 'hashed',
        overrideDefaultEmailVerification: true,
        disableSignUp: true,
        sendVerificationOTP: async ({ email, otp, type }) => {
          await mailer.send(otpEmail(email, otp, type));
        },
      }),
      ...(env.AUTH_CHECK_PWNED_PASSWORDS ? [haveIBeenPwned()] : []),
    ],
  });
}

export type Auth = ReturnType<typeof createAuth>;
