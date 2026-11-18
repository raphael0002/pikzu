import { Injectable, Logger, NotFoundException, type OnModuleInit } from '@nestjs/common';
import { formatNpr, isStaff } from '@pikzu/contracts';
import { Prisma, PrismaClient, type Invoice } from '@pikzu/db';
import { FieldCipher } from '../../platform/crypto/field-cipher.js';
import { Outbox } from '../../platform/outbox/outbox.js';
import type { AuthUser } from '../identity/decorators.js';
import type { AddressView } from '../orders/address.service.js';
import { ORDER_STATE_CHANGED } from '../orders/order-state.service.js';

interface InvoiceLine {
  description: string;
  quantity: number;
  amountPaisa: number;
}

const BUYER_CONTEXT = 'invoices.buyer';
const escapeHtml = (value: string) =>
  value.replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!,
  );

/**
 * E-invoice for every order, including COD: issued when money is secured (prepaid
 * capture, or COD delivery). Invoices are immutable (DB trigger) and kept 5 years.
 */
@Injectable()
export class InvoiceService implements OnModuleInit {
  private readonly logger = new Logger(InvoiceService.name);

  constructor(
    private readonly db: PrismaClient,
    private readonly outbox: Outbox,
    private readonly cipher: FieldCipher,
  ) {}

  onModuleInit(): void {
    this.outbox.on(ORDER_STATE_CHANGED, async ({ aggregateId, payload }) => {
      const order = await this.db.order.findUnique({
        where: { id: aggregateId },
        select: { paymentMethod: true },
      });
      if (!order) return;
      const due = order.paymentMethod === 'cod' ? payload.to === 'DELIVERED' : payload.to === 'PAID_HELD';
      if (due) await this.issue(aggregateId);
    });
  }

  async issue(orderId: string): Promise<void> {
    if (await this.db.invoice.findUnique({ where: { orderId }, select: { id: true } })) return;
    const order = await this.db.order.findUniqueOrThrow({
      where: { id: orderId },
      include: {
        items: true,
        seller: {
          select: { handle: true, displayName: true, type: true, panVat: true, ecomListingNo: true },
        },
      },
    });
    const address = this.cipher.decryptJson<AddressView>(order.shippingAddressEnc, 'orders.shipping_address');
    const lines: InvoiceLine[] = [
      ...order.items.map((i) => ({ description: i.titleSnapshot, quantity: 1, amountPaisa: i.pricePaisa })),
      { description: 'Pikzu Buyer Protection fee', quantity: 1, amountPaisa: order.protectionFeePaisa },
      {
        description: `Delivery (${order.courier ?? 'courier'})`,
        quantity: 1,
        amountPaisa: order.deliveryFeePaisa,
      },
    ];
    const year = new Date().getUTCFullYear();
    try {
      await this.db.$transaction(async (tx) => {
        const [{ n }] = await tx.$queryRaw<[{ n: bigint }]>`SELECT nextval('invoice_number_seq') AS n`;
        await tx.invoice.create({
          data: {
            number: `PZ-INV-${year}-${String(n).padStart(6, '0')}`,
            orderId,
            sellerSnapshot: order.seller as Prisma.InputJsonObject,
            buyerSnapshotEnc: this.cipher.encryptJson(
              {
                name: address.recipientName,
                address: `${address.tole}, ${address.municipality}-${address.ward}, ${address.district}`,
              },
              BUYER_CONTEXT,
            ),
            lines: lines as unknown as Prisma.InputJsonArray,
            itemPaisa: order.itemPaisa,
            protectionFeePaisa: order.protectionFeePaisa,
            deliveryFeePaisa: order.deliveryFeePaisa,
            totalPaisa: order.totalPaisa,
            paymentMethod: order.paymentMethod,
          },
        });
      });
    } catch (error) {
      // Concurrent issue for the same order: the other one won.
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return;
      throw error;
    }
    this.logger.log(`invoice issued for order ${order.number}`);
  }

  async forOrder(viewer: AuthUser, orderId: string) {
    const order = await this.db.order.findUnique({
      where: { id: orderId },
      select: { number: true, buyerUserId: true, seller: { select: { userId: true } }, invoice: true },
    });
    const allowed =
      order &&
      (order.buyerUserId === viewer.id || order.seller.userId === viewer.id || isStaff(viewer.roles));
    if (!allowed || !order.invoice) throw new NotFoundException();
    return this.present(order.invoice, order.number);
  }

  async html(viewer: AuthUser, orderId: string): Promise<string> {
    const inv = await this.forOrder(viewer, orderId);
    const row = (l: InvoiceLine) =>
      `<tr><td>${escapeHtml(l.description)}</td><td>${l.quantity}</td><td style="text-align:right">${formatNpr(l.amountPaisa)}</td></tr>`;
    const seller = inv.seller as {
      displayName: string;
      panVat?: string | null;
      ecomListingNo?: string | null;
    };
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Invoice ${escapeHtml(inv.number)}</title>
<style>body{font-family:Inter,'Noto Sans Devanagari',Arial,sans-serif;max-width:720px;margin:32px auto;color:#111}
table{width:100%;border-collapse:collapse}td,th{padding:8px;border-bottom:1px solid #ddd;text-align:left}
.total td{font-weight:700;border-top:2px solid #111}</style></head><body>
<h1>Tax invoice ${escapeHtml(inv.number)}</h1>
<p>Order ${escapeHtml(inv.orderNumber)} · Issued ${escapeHtml(inv.issuedAt.toISOString().slice(0, 10))} · Paid by ${escapeHtml(inv.paymentMethod)}</p>
<p><strong>Seller:</strong> ${escapeHtml(seller.displayName)}${seller.panVat ? ` · PAN/VAT ${escapeHtml(seller.panVat)}` : ''}${seller.ecomListingNo ? ` · E-commerce listing ${escapeHtml(seller.ecomListingNo)}` : ''}</p>
<p><strong>Buyer:</strong> ${escapeHtml(inv.buyer.name)}, ${escapeHtml(inv.buyer.address)}</p>
<table><thead><tr><th>Description</th><th>Qty</th><th style="text-align:right">Amount</th></tr></thead><tbody>
${inv.lines.map(row).join('\n')}
<tr class="total"><td colspan="2">Total</td><td style="text-align:right">${formatNpr(inv.totalPaisa)}</td></tr></tbody></table>
<p style="font-size:12px;color:#555">Marketplace facilitated by Pikzu. Buyer Protection terms apply.</p></body></html>`;
  }

  private present(invoice: Invoice, orderNumber: string) {
    return {
      number: invoice.number,
      orderId: invoice.orderId,
      orderNumber,
      issuedAt: invoice.issuedAt,
      seller: invoice.sellerSnapshot,
      buyer: this.cipher.decryptJson<{ name: string; address: string }>(
        invoice.buyerSnapshotEnc,
        BUYER_CONTEXT,
      ),
      lines: invoice.lines as unknown as InvoiceLine[],
      itemPaisa: invoice.itemPaisa,
      protectionFeePaisa: invoice.protectionFeePaisa,
      deliveryFeePaisa: invoice.deliveryFeePaisa,
      totalPaisa: invoice.totalPaisa,
      paymentMethod: invoice.paymentMethod,
    };
  }
}
