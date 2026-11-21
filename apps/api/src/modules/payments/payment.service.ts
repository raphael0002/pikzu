import { SettingsService } from '../../platform/settings/settings.service.js';
import { createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto';
import {
  BadGatewayException,
  ConflictException,
  Injectable,
  Logger,
  NotFoundException,
} from '@nestjs/common';
import { PrismaClient, type Gateway, type PaymentAttempt, type PaymentPurpose, type Prisma } from '@pikzu/db';
import { GatewayError, verifyEsewaCallback } from '@pikzu/nepal-pay';
import { AppConfig } from '../../platform/config/config.module.js';
import type { AuthUser } from '../identity/decorators.js';
import { OrderStateService } from '../orders/order-state.service.js';
import { PaymentGateways, type CheckoutInstruction, type GatewayVerdict } from './gateways.js';

const RECHECK_AFTER_MS = 5 * 60_000;
/** The plan's reconciliation window: re-check every 5 minutes for an hour. */
const RECONCILE_WINDOW_MS = 65 * 60_000;
const REFUND_DUE_DAYS = 7;

export type SettleResult = 'success' | 'pending' | 'failed';

/** Runs inside the settlement transaction when a non-order purchase is captured. */
export type CaptureHandler = (tx: Prisma.TransactionClient, attempt: PaymentAttempt) => Promise<void>;

const PURCHASE_WINDOW_MS = 30 * 60_000;

export type ReturnTo = 'web' | 'app';
/** Android intent filter for payment results (com.pikzu.app). */
export const APP_RETURN_URL = 'pikzu://payment';

type LaunchPage =
  { status: 200; html: string; nonce: string } | { status: 302; location: string } | { status: 403 | 410 };

const HTML_ESCAPES: Record<string, string> = {
  '&': '&amp;',
  '<': '&lt;',
  '>': '&gt;',
  '"': '&quot;',
  "'": '&#39;',
};
const escapeHtml = (value: string) => value.replace(/[&<>"']/g, (c) => HTML_ESCAPES[c]!);

@Injectable()
export class PaymentService {
  private readonly logger = new Logger(PaymentService.name);
  private readonly captureHandlers = new Map<PaymentPurpose, CaptureHandler>();

  constructor(
    private readonly db: PrismaClient,
    private readonly gateways: PaymentGateways,
    private readonly states: OrderStateService,
    private readonly config: AppConfig,
    private readonly settings: SettingsService,
  ) {}

  async initiate(
    buyer: AuthUser,
    input: { orderId: string; gateway: Gateway; returnTo?: ReturnTo | undefined },
  ) {
    this.gateways.assertEnabled(input.gateway);
    await this.settings.assertOn(`payments.${input.gateway}`);
    const order = await this.db.order.findFirst({ where: { id: input.orderId, buyerUserId: buyer.id } });
    if (!order) throw new NotFoundException();
    if (order.state !== 'CREATED' && order.state !== 'PAYMENT_PENDING') {
      throw new ConflictException({
        message: 'This order is not awaiting payment',
        code: 'NOT_AWAITING_PAYMENT',
      });
    }
    if (!order.paymentExpiresAt || order.paymentExpiresAt <= new Date()) {
      throw new ConflictException({
        message: 'The payment window has closed',
        code: 'PAYMENT_WINDOW_CLOSED',
      });
    }

    const attempt = await this.db.$transaction(async (tx) => {
      if (order.paymentMethod !== input.gateway) {
        // Buyers may switch wallets (e.g. eSewa failed → Khalti); the total never changes.
        await tx.order.update({ where: { id: order.id }, data: { paymentMethod: input.gateway } });
      }
      if (order.state === 'CREATED') {
        await this.states.applyInTx(tx, order.id, 'START_PAYMENT', { type: 'buyer', id: buyer.id });
      }
      return tx.paymentAttempt.create({
        data: {
          id: randomUUID(),
          purpose: 'order',
          referenceId: order.id,
          gateway: input.gateway,
          amountPaisa: order.totalPaisa,
          expiresAt: order.paymentExpiresAt!,
        },
      });
    });

    return this.startAttempt(attempt, `order ${order.number}`, input.returnTo ?? 'web');
  }

  /** Boosts, Pro subscriptions and other platform purchases. */
  async initiatePurchase(input: {
    purpose: Exclude<PaymentPurpose, 'order'>;
    referenceId: string;
    amountPaisa: number;
    gateway: Gateway;
    label: string;
    returnTo?: ReturnTo | undefined;
  }) {
    this.gateways.assertEnabled(input.gateway);
    await this.settings.assertOn(`payments.${input.gateway}`);
    const attempt = await this.db.paymentAttempt.create({
      data: {
        id: randomUUID(),
        purpose: input.purpose,
        referenceId: input.referenceId,
        gateway: input.gateway,
        amountPaisa: input.amountPaisa,
        expiresAt: new Date(Date.now() + PURCHASE_WINDOW_MS),
      },
    });
    return this.startAttempt(attempt, input.label, input.returnTo ?? 'web');
  }

  /** Registers what happens when a purchase of this purpose is captured. */
  onCapture(purpose: Exclude<PaymentPurpose, 'order'>, handler: CaptureHandler): void {
    this.captureHandlers.set(purpose, handler);
  }

  private async startAttempt(attempt: PaymentAttempt, label: string, returnTo: ReturnTo) {
    try {
      const { instruction, gatewayRef } = await this.gateways.start(attempt, label);
      await this.db.paymentAttempt.update({
        where: { id: attempt.id },
        data: {
          gatewayRef: gatewayRef ?? null,
          request: { ...instruction, returnTo } as unknown as Prisma.InputJsonObject,
        },
      });
      return {
        attemptId: attempt.id,
        ...instruction,
        // Native apps open this in a Custom Tab: it carries the wallet hand-off without a web session.
        launchUrl: `${this.config.env.API_PUBLIC_URL}/v1/payments/launch?t=${this.launchToken(attempt.id, attempt.expiresAt)}`,
      } satisfies { attemptId: string; launchUrl: string } & CheckoutInstruction;
    } catch (error) {
      await this.db.paymentAttempt.update({
        where: { id: attempt.id },
        data: { status: 'failed', rawResponse: errorJson(error) },
      });
      this.logger.warn(`initiate ${attempt.gateway} failed: ${(error as Error).message}`);
      throw new BadGatewayException({
        message: `${attempt.gateway} is not responding, try again`,
        code: 'GATEWAY_ERROR',
      });
    }
  }

  private launchSecret(): Buffer {
    return createHmac('sha256', this.config.env.BETTER_AUTH_SECRET).update('pikzu:payment-launch').digest();
  }

  private launchToken(attemptId: string, expiresAt: Date): string {
    const payload = `${attemptId}.${expiresAt.getTime()}`;
    return `${payload}.${createHmac('sha256', this.launchSecret()).update(payload).digest('base64url')}`;
  }

  /**
   * Wallet hand-off page for native apps (Custom Tabs cannot POST a form). Signed and short-lived;
   * it only re-serves the instruction already created for this attempt.
   */
  async launchPage(token: string): Promise<LaunchPage> {
    const [attemptId, exp, mac] = token.split('.');
    if (!attemptId || !exp || !mac) return { status: 403 };
    // Compare the encoded MAC: base64url decoding ignores trailing pad bits, so bytes alone accept variants.
    const expected = Buffer.from(
      createHmac('sha256', this.launchSecret()).update(`${attemptId}.${exp}`).digest('base64url'),
    );
    const given = Buffer.from(mac);
    if (given.length !== expected.length || !timingSafeEqual(given, expected)) return { status: 403 };
    if (Number(exp) < Date.now()) return { status: 410 };
    const attempt = await this.db.paymentAttempt.findUnique({ where: { id: attemptId } });
    if (!attempt || !['initiated', 'pending'].includes(attempt.status)) return { status: 410 };
    const instruction = attempt.request as unknown as CheckoutInstruction | null;
    if (!instruction) return { status: 410 };
    if (instruction.type === 'redirect') return { status: 302, location: instruction.url };
    const nonce = randomBytes(16).toString('base64');
    const inputs = Object.entries(instruction.fields)
      .map(([k, v]) => `<input type="hidden" name="${escapeHtml(k)}" value="${escapeHtml(String(v))}">`)
      .join('');
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Opening wallet</title></head>
<body style="font-family:sans-serif;background:#0B0B0F;color:#F4F4F5;display:grid;place-items:center;height:100vh;margin:0">
<form id="pay" method="POST" action="${escapeHtml(instruction.action)}">${inputs}<noscript><button type="submit">Continue to payment</button></noscript></form>
<p>Opening your wallet...</p><script nonce="${nonce}">document.getElementById('pay').submit()</script></body></html>`;
    return { status: 200, html, nonce };
  }

  // ---- callbacks: each returns where to send the buyer's browser --------------

  async esewaCallback(data: string | undefined): Promise<string> {
    let attemptId: string;
    try {
      attemptId = verifyEsewaCallback(this.gateways.esewaConfig, data ?? '').transactionUuid;
    } catch (error) {
      this.logger.warn(`rejected eSewa callback: ${(error as Error).message}`);
      return this.redirect(undefined, 'failed');
    }
    await this.db.paymentAttempt.updateMany({ where: { id: attemptId }, data: { signatureValid: true } });
    return this.settleAndRedirect(attemptId);
  }

  esewaFailure(attemptId: string | undefined): Promise<string> {
    // The status check decides: buyers can reach failure_url manually.
    return this.settleAndRedirect(attemptId);
  }

  async khaltiCallback(pidx: string | undefined): Promise<string> {
    const attempt = pidx
      ? await this.db.paymentAttempt.findFirst({ where: { gateway: 'khalti', gatewayRef: pidx } })
      : null;
    return this.settleAndRedirect(attempt?.id);
  }

  async connectIpsCallback(txnId: string | undefined): Promise<string> {
    const attempt = txnId
      ? await this.db.paymentAttempt.findFirst({ where: { gateway: 'connectips', gatewayRef: txnId } })
      : null;
    return this.settleAndRedirect(attempt?.id);
  }

  private async settleAndRedirect(attemptId: string | undefined): Promise<string> {
    const attempt = attemptId ? await this.db.paymentAttempt.findUnique({ where: { id: attemptId } }) : null;
    if (!attempt) return this.redirect(undefined, 'failed');
    return this.redirect(attempt, await this.settle(attempt.id));
  }

  private redirect(attempt: PaymentAttempt | undefined, result: SettleResult): string {
    const base = this.config.env.WEB_URL;
    if (!attempt) return `${base}/orders?payment=${result}`;
    if ((attempt.request as { returnTo?: ReturnTo } | null)?.returnTo === 'app') {
      const subject =
        attempt.purpose === 'order' ? `order=${attempt.referenceId}` : `purpose=${attempt.purpose}`;
      return `${APP_RETURN_URL}?${subject}&result=${result}`;
    }
    const path = {
      order: `/orders/${attempt.referenceId}`,
      boost: '/seller/listings',
      pro_subscription: '/seller/pro',
    }[attempt.purpose];
    return `${base}${path}?payment=${result}`;
  }

  // ---- settlement ---------------------------------------------------------------

  /**
   * Verifies an attempt with the gateway and applies the result. Idempotent and safe to
   * run concurrently (row lock on the attempt + order state compare-and-swap).
   */
  async settle(attemptId: string, opts: { final?: boolean } = {}): Promise<SettleResult> {
    const attempt = await this.db.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId } });
    if (attempt.status === 'completed') return 'success';

    let verdict: GatewayVerdict;
    try {
      verdict = await this.gateways.verify(attempt);
    } catch (error) {
      await this.db.paymentAttempt.update({
        where: { id: attemptId },
        data: {
          status: error instanceof GatewayError && !error.retryable ? attempt.status : 'ambiguous',
          checkCount: { increment: 1 },
          lastCheckedAt: new Date(),
          statusCheck: errorJson(error),
        },
      });
      return 'pending';
    }

    return this.db.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM payment_attempts WHERE id = ${attemptId}::uuid FOR UPDATE`;
      const locked = await tx.paymentAttempt.findUniqueOrThrow({ where: { id: attemptId } });
      if (locked.status === 'completed') return 'success';

      const checked = {
        checkCount: { increment: 1 },
        lastCheckedAt: new Date(),
        statusCheck: verdict.raw as Prisma.InputJsonObject,
      };

      if (verdict.outcome === 'completed') {
        if (verdict.amountPaisa !== locked.amountPaisa) {
          this.logger.error(
            `AMOUNT MISMATCH attempt ${attemptId}: expected ${locked.amountPaisa}, gateway ${verdict.amountPaisa}`,
          );
          await tx.paymentAttempt.update({
            where: { id: attemptId },
            data: { ...checked, status: 'failed' },
          });
          return 'failed';
        }
        await tx.paymentAttempt.update({
          where: { id: attemptId },
          data: {
            ...checked,
            status: 'completed',
            completedAt: new Date(),
            gatewayRef: verdict.gatewayRef ?? locked.gatewayRef,
          },
        });
        await this.applyCapture(tx, locked);
        return 'success';
      }

      if (verdict.outcome === 'failed' || verdict.outcome === 'refunded') {
        await tx.paymentAttempt.update({ where: { id: attemptId }, data: { ...checked, status: 'failed' } });
        return 'failed';
      }

      // pending / not_found: keep checking until the reconciliation window closes.
      const status = opts.final ? (verdict.outcome === 'not_found' ? 'expired' : 'ambiguous') : 'pending';
      await tx.paymentAttempt.update({ where: { id: attemptId }, data: { ...checked, status } });
      return opts.final && status === 'expired' ? 'failed' : 'pending';
    });
  }

  private async applyCapture(tx: Prisma.TransactionClient, attempt: PaymentAttempt): Promise<void> {
    if (attempt.purpose !== 'order') {
      const handler = this.captureHandlers.get(attempt.purpose);
      if (!handler) throw new Error(`no capture handler for ${attempt.purpose}`);
      await handler(tx, attempt);
      return;
    }
    const order = await tx.order.findUniqueOrThrow({ where: { id: attempt.referenceId } });
    if (order.state === 'PAYMENT_PENDING') {
      await this.states.applyInTx(
        tx,
        order.id,
        'PAYMENT_CONFIRMED',
        { type: 'gateway', id: attempt.gateway },
        { payload: { attemptId: attempt.id, gateway: attempt.gateway } },
      );
      return;
    }
    // Paid after expiry/cancellation, or paid twice via two wallets: refund this capture.
    const reason = order.state === 'CANCELLED' ? 'late_payment' : 'duplicate_payment';
    this.logger.warn(`order ${order.id} in ${order.state}: refunding attempt ${attempt.id} (${reason})`);
    await tx.refund.create({
      data: {
        orderId: order.id,
        paymentAttemptId: attempt.id,
        amountPaisa: attempt.amountPaisa,
        reason,
        dueBy: new Date(Date.now() + REFUND_DUE_DAYS * 86_400_000),
      },
    });
  }

  /** Every 5 minutes: re-check open attempts for up to an hour (lost callbacks, slow wallets). */
  async reconcile(): Promise<number> {
    const now = Date.now();
    const open = await this.db.paymentAttempt.findMany({
      where: {
        status: { in: ['initiated', 'pending', 'ambiguous'] },
        createdAt: { gte: new Date(now - RECONCILE_WINDOW_MS * 2) },
        OR: [{ lastCheckedAt: null }, { lastCheckedAt: { lte: new Date(now - RECHECK_AFTER_MS) } }],
      },
      select: { id: true, createdAt: true },
      take: 200,
    });
    for (const attempt of open) {
      const final = now - attempt.createdAt.getTime() > RECONCILE_WINDOW_MS;
      await this.settle(attempt.id, { final }).catch((error: Error) =>
        this.logger.warn(`reconcile ${attempt.id}: ${error.message}`),
      );
    }
    return open.length;
  }
}

function errorJson(error: unknown): Prisma.InputJsonObject {
  return error instanceof GatewayError
    ? {
        gateway: error.gateway,
        message: error.message,
        retryable: error.retryable,
        httpStatus: error.httpStatus ?? null,
      }
    : { message: (error as Error).message };
}
