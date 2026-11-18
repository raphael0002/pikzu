import { createSign } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import { AppConfig } from '../../platform/config/config.module.js';

export interface PushMessage {
  title: string;
  body: string;
  data: Record<string, string>;
}

/** Push transport. `invalidTokens` lets callers prune uninstalled devices. */
export abstract class PushSender {
  abstract send(tokens: string[], message: PushMessage): Promise<{ invalidTokens: string[] }>;
}

export abstract class SmsSender {
  abstract send(phone: string, text: string): Promise<void>;
}

interface ServiceAccount {
  client_email: string;
  private_key: string;
}

/** Firebase Cloud Messaging HTTP v1 with a service-account OAuth token (no SDK needed). */
@Injectable()
export class FcmPushSender extends PushSender {
  private readonly logger = new Logger(FcmPushSender.name);
  private token: { value: string; expiresAt: number } | undefined;

  constructor(
    private readonly projectId: string,
    private readonly account: ServiceAccount,
  ) {
    super();
  }

  async send(tokens: string[], message: PushMessage): Promise<{ invalidTokens: string[] }> {
    const accessToken = await this.accessToken();
    const invalidTokens: string[] = [];
    await Promise.all(
      tokens.map(async (token) => {
        const res = await fetch(`https://fcm.googleapis.com/v1/projects/${this.projectId}/messages:send`, {
          method: 'POST',
          headers: { authorization: `Bearer ${accessToken}`, 'content-type': 'application/json' },
          body: JSON.stringify({
            message: {
              token,
              notification: { title: message.title, body: message.body },
              data: message.data,
              android: { priority: 'high' },
            },
          }),
          signal: AbortSignal.timeout(10_000),
        });
        if (res.status === 404 || res.status === 400) invalidTokens.push(token);
        else if (!res.ok) this.logger.warn(`FCM ${res.status} for token …${token.slice(-6)}`);
      }),
    );
    return { invalidTokens };
  }

  private async accessToken(): Promise<string> {
    if (this.token && this.token.expiresAt > Date.now() + 60_000) return this.token.value;
    const now = Math.floor(Date.now() / 1000);
    const encode = (obj: object) => Buffer.from(JSON.stringify(obj)).toString('base64url');
    const unsigned = `${encode({ alg: 'RS256', typ: 'JWT' })}.${encode({
      iss: this.account.client_email,
      scope: 'https://www.googleapis.com/auth/firebase.messaging',
      aud: 'https://oauth2.googleapis.com/token',
      iat: now,
      exp: now + 3600,
    })}`;
    const signature = createSign('RSA-SHA256').update(unsigned).sign(this.account.private_key, 'base64url');
    const res = await fetch('https://oauth2.googleapis.com/token', {
      method: 'POST',
      headers: { 'content-type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
        assertion: `${unsigned}.${signature}`,
      }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`FCM OAuth failed: ${res.status}`);
    const body = (await res.json()) as { access_token: string; expires_in: number };
    this.token = { value: body.access_token, expiresAt: Date.now() + body.expires_in * 1000 };
    return body.access_token;
  }
}

export class NoopPushSender extends PushSender {
  async send(): Promise<{ invalidTokens: string[] }> {
    return { invalidTokens: [] };
  }
}

/** Sparrow SMS (api.sparrowsms.com) — a widely used Nepali SMS gateway. */
export class SparrowSmsSender extends SmsSender {
  constructor(
    private readonly token: string,
    private readonly from: string,
  ) {
    super();
  }

  async send(phone: string, text: string): Promise<void> {
    const res = await fetch('https://api.sparrowsms.com/v2/sms/', {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ token: this.token, from: this.from, to: phone, text }),
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) throw new Error(`Sparrow SMS failed: ${res.status}`);
  }
}

export class LogSmsSender extends SmsSender {
  private readonly logger = new Logger('SMS');

  async send(phone: string, text: string): Promise<void> {
    this.logger.log(`to …${phone.slice(-4)}: ${text}`);
  }
}

export const senderProviders = [
  {
    provide: PushSender,
    inject: [AppConfig],
    useFactory: ({ env }: AppConfig): PushSender =>
      env.FCM_PROJECT_ID && env.FCM_SERVICE_ACCOUNT_JSON_BASE64
        ? new FcmPushSender(
            env.FCM_PROJECT_ID,
            JSON.parse(
              Buffer.from(env.FCM_SERVICE_ACCOUNT_JSON_BASE64, 'base64').toString('utf8'),
            ) as ServiceAccount,
          )
        : new NoopPushSender(),
  },
  {
    provide: SmsSender,
    inject: [AppConfig],
    useFactory: ({ env }: AppConfig): SmsSender =>
      env.SPARROW_SMS_TOKEN
        ? new SparrowSmsSender(env.SPARROW_SMS_TOKEN, env.SPARROW_SMS_FROM)
        : new LogSmsSender(),
  },
];
