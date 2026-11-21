import { Injectable, UnprocessableEntityException } from '@nestjs/common';
import type { Gateway, PaymentAttempt } from '@pikzu/db';
import {
  CONNECTIPS_UAT,
  ESEWA_PRODUCTION_URLS,
  ESEWA_SANDBOX,
  KHALTI_PRODUCTION_URL,
  KHALTI_SANDBOX_URL,
  buildConnectIpsForm,
  buildEsewaForm,
  checkEsewaStatus,
  initiateKhalti,
  lookupKhalti,
  validateConnectIps,
  type ConnectIpsConfig,
  type EsewaConfig,
  type FetchLike,
  type KhaltiConfig,
} from '@pikzu/nepal-pay';
import { AppConfig } from '../../platform/config/config.module.js';

/** Outbound HTTP for gateways (overridden in tests). */
@Injectable()
export class GatewayHttp {
  fetch: FetchLike = (url, init) => fetch(url, init);
}

export type CheckoutInstruction =
  { type: 'form'; action: string; fields: Record<string, string> } | { type: 'redirect'; url: string };

/** Normalised gateway verdict. Only `completed` with a matching amount is a capture. */
export interface GatewayVerdict {
  outcome: 'completed' | 'pending' | 'not_found' | 'failed' | 'refunded';
  amountPaisa?: number;
  gatewayRef?: string | null;
  raw: unknown;
}

@Injectable()
export class PaymentGateways {
  private readonly esewa: EsewaConfig;
  private readonly khalti: KhaltiConfig | undefined;
  private readonly connectips: ConnectIpsConfig | undefined;

  constructor(
    private readonly config: AppConfig,
    private readonly http: GatewayHttp,
  ) {
    const env = config.env;
    this.esewa = {
      productCode: env.ESEWA_PRODUCT_CODE,
      secretKey: env.ESEWA_SECRET_KEY,
      ...(env.ESEWA_ENV === 'production'
        ? ESEWA_PRODUCTION_URLS
        : { formUrl: ESEWA_SANDBOX.formUrl, statusUrl: ESEWA_SANDBOX.statusUrl }),
    };
    this.khalti = env.KHALTI_SECRET_KEY
      ? {
          secretKey: env.KHALTI_SECRET_KEY,
          baseUrl: env.KHALTI_ENV === 'production' ? KHALTI_PRODUCTION_URL : KHALTI_SANDBOX_URL,
        }
      : undefined;
    this.connectips =
      env.CONNECTIPS_MERCHANT_ID &&
      env.CONNECTIPS_APP_ID &&
      env.CONNECTIPS_APP_NAME &&
      env.CONNECTIPS_APP_PASSWORD &&
      env.CONNECTIPS_PRIVATE_KEY_PEM_BASE64
        ? {
            merchantId: env.CONNECTIPS_MERCHANT_ID,
            appId: env.CONNECTIPS_APP_ID,
            appName: env.CONNECTIPS_APP_NAME,
            appPassword: env.CONNECTIPS_APP_PASSWORD,
            privateKeyPem: Buffer.from(env.CONNECTIPS_PRIVATE_KEY_PEM_BASE64, 'base64').toString('utf8'),
            gatewayUrl: env.CONNECTIPS_GATEWAY_URL ?? CONNECTIPS_UAT.gatewayUrl,
            validateUrl: env.CONNECTIPS_VALIDATE_URL ?? CONNECTIPS_UAT.validateUrl,
          }
        : undefined;
  }

  get esewaConfig(): EsewaConfig {
    return this.esewa;
  }

  /** The gateway has credentials (eSewa always: it falls back to the public UAT merchant). */
  isConfigured(gateway: Gateway): boolean {
    return (
      gateway === 'esewa' ||
      (gateway === 'khalti' && Boolean(this.khalti)) ||
      (gateway === 'connectips' && Boolean(this.connectips))
    );
  }

  assertEnabled(gateway: Gateway): void {
    if (!this.isConfigured(gateway)) {
      throw new UnprocessableEntityException({
        message: `${gateway} is not available right now`,
        code: 'GATEWAY_UNAVAILABLE',
      });
    }
  }

  /** `label` is what the buyer sees in their wallet (order number, "Drop Boost", …). */
  async start(
    attempt: PaymentAttempt,
    label: string,
  ): Promise<{ instruction: CheckoutInstruction; gatewayRef?: string }> {
    const callback = (path: string) => `${this.config.env.API_PUBLIC_URL}/v1/payments/${path}`;
    switch (attempt.gateway) {
      case 'esewa':
        return {
          instruction: {
            type: 'form',
            ...buildEsewaForm(this.esewa, {
              amountPaisa: attempt.amountPaisa,
              transactionUuid: attempt.id,
              successUrl: callback('esewa/callback'),
              failureUrl: callback(`esewa/failure?attempt=${attempt.id}`),
            }),
          },
        };
      case 'khalti': {
        const res = await initiateKhalti(
          this.khalti!,
          {
            amountPaisa: attempt.amountPaisa,
            purchaseOrderId: attempt.id,
            purchaseOrderName: `Pikzu ${label}`,
            returnUrl: callback('khalti/callback'),
            websiteUrl: this.config.env.WEB_URL,
          },
          this.http.fetch,
        );
        return { instruction: { type: 'redirect', url: res.paymentUrl }, gatewayRef: res.pidx };
      }
      case 'connectips': {
        // ConnectIPS TXNID is limited to 20 characters.
        const txnId = attempt.id.replace(/-/g, '').slice(0, 20);
        return {
          instruction: {
            type: 'form',
            ...buildConnectIpsForm(this.connectips!, {
              txnId,
              amountPaisa: attempt.amountPaisa,
              referenceId: label.replace(/[^A-Za-z0-9-]/g, '').slice(0, 20) || txnId,
              remarks: `Pikzu ${label}`.slice(0, 50),
              particulars: label.slice(0, 50),
            }),
          },
          gatewayRef: txnId,
        };
      }
    }
  }

  /** Authoritative server-to-server check. Never trust redirects alone. */
  async verify(attempt: PaymentAttempt): Promise<GatewayVerdict> {
    switch (attempt.gateway) {
      case 'esewa': {
        const res = await checkEsewaStatus(
          this.esewa,
          { transactionUuid: attempt.id, amountPaisa: attempt.amountPaisa },
          this.http.fetch,
        );
        const outcome = (
          {
            COMPLETE: 'completed',
            PENDING: 'pending',
            AMBIGUOUS: 'pending',
            NOT_FOUND: 'not_found',
            CANCELED: 'failed',
            FULL_REFUND: 'refunded',
            PARTIAL_REFUND: 'refunded',
          } as const
        )[res.status];
        return { outcome, amountPaisa: res.totalAmountPaisa, gatewayRef: res.refId, raw: res };
      }
      case 'khalti': {
        if (!attempt.gatewayRef) return { outcome: 'not_found', raw: null };
        const res = await lookupKhalti(this.khalti!, attempt.gatewayRef, this.http.fetch);
        const outcome = (
          {
            Completed: 'completed',
            Pending: 'pending',
            Initiated: 'pending',
            Expired: 'failed',
            'User canceled': 'failed',
            Refunded: 'refunded',
            'Partially Refunded': 'refunded',
          } as const
        )[res.status];
        return {
          outcome,
          amountPaisa: res.totalAmountPaisa,
          gatewayRef: res.transactionId ?? attempt.gatewayRef,
          raw: res,
        };
      }
      case 'connectips': {
        const res = await validateConnectIps(
          this.connectips!,
          { txnId: attempt.gatewayRef ?? attempt.id, amountPaisa: attempt.amountPaisa },
          this.http.fetch,
        );
        const outcome =
          res.status === 'SUCCESS' ? 'completed' : res.status === 'FAILED' ? 'failed' : 'pending';
        // validatetxn confirms our amount; it does not echo a different one.
        return { outcome, amountPaisa: attempt.amountPaisa, gatewayRef: attempt.gatewayRef, raw: res };
      }
    }
  }
}
