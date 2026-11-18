/**
 * Double-entry postings as pure functions. Debits are positive, credits negative, and
 * every posting sums to zero (the database re-checks this at commit).
 *
 * Account codes are custody-neutral: `psp_clearing` is "money held by the licensed PSP
 * or bank on our behalf" (Option A) or "our segregated collection account" (Option B).
 */
export const ACCOUNT = {
  /** Asset: funds at the PSP/bank awaiting settlement or payout. */
  pspClearing: 'psp_clearing',
  /** Asset: our bank account (COD remittances land here). */
  bankClearing: 'bank_clearing',
  /** Liability: buyer money held until release (buyer protection). */
  escrowHeld: 'escrow_held',
  /** Liability per seller / consignor. */
  sellerPayable: 'seller_payable',
  consignorPayable: 'consignor_payable',
  /** Liability per courier for delivery fees. */
  deliveryPayable: 'delivery_payable',
  /** Asset per courier: COD cash collected but not yet remitted. */
  courierCodReceivable: 'courier_cod_receivable',
  /** Income: buyer protection fees, boosts, Pro subscriptions. */
  platformRevenue: 'platform_revenue',
  /** Expense: delivery we absorb on refunds. */
  courierCosts: 'courier_costs',
  /** Expense: gateway fees. */
  gatewayFees: 'gateway_fees',
  /** Expense: platform-funded promo codes (e.g. NEW100); seller-funded codes lower item prices instead. */
  promoExpense: 'promo_expense',
} as const;

export interface AccountRef {
  code: string;
  ownerId: string;
}

export interface Line {
  account: AccountRef;
  amount: bigint;
}

export interface OrderMoney {
  orderId: string;
  sellerId: string;
  courier: string | null;
  itemPaisa: number;
  protectionFeePaisa: number;
  deliveryFeePaisa: number;
  totalPaisa: number;
  /** Platform-funded promo: the buyer pays this much less; the seller is paid in full. */
  platformDiscountPaisa?: number;
  items: { pricePaisa: number; consignorId?: string | null; consignorShareBps?: number | null }[];
}

const platform = (code: string): AccountRef => ({ code, ownerId: '' });
const owned = (code: string, ownerId: string): AccountRef => ({ code, ownerId });
const line = (account: AccountRef, amount: number | bigint): Line => ({ account, amount: BigInt(amount) });

/** Drops zero lines (e.g. free delivery) and merges duplicates on the same account. */
function compact(lines: Line[]): Line[] {
  const merged = new Map<string, Line>();
  for (const l of lines) {
    const key = `${l.account.code}|${l.account.ownerId}`;
    const existing = merged.get(key);
    merged.set(key, existing ? { account: l.account, amount: existing.amount + l.amount } : l);
  }
  return [...merged.values()].filter((l) => l.amount !== 0n);
}

function assertConsistent(order: OrderMoney): void {
  const items = order.items.reduce((acc, i) => acc + i.pricePaisa, 0);
  const total =
    order.itemPaisa + order.protectionFeePaisa + order.deliveryFeePaisa - (order.platformDiscountPaisa ?? 0);
  if (items !== order.itemPaisa || order.totalPaisa !== total) {
    throw new Error(`order ${order.orderId}: item/total amounts are inconsistent`);
  }
}

function courierAccount(order: OrderMoney, code: string): AccountRef {
  return owned(code, order.courier ?? 'unassigned');
}

/** Prepaid capture verified with the gateway: buyer funds now held. */
export function paymentCaptured(order: OrderMoney): Line[] {
  assertConsistent(order);
  return compact([
    line(platform(ACCOUNT.pspClearing), order.totalPaisa),
    line(platform(ACCOUNT.escrowHeld), -order.totalPaisa),
  ]);
}

/** COD delivered: the courier holds the cash, we hold the buyer-protection liability. */
export function codCollected(order: OrderMoney): Line[] {
  assertConsistent(order);
  return compact([
    line(courierAccount(order, ACCOUNT.courierCodReceivable), order.totalPaisa),
    line(platform(ACCOUNT.escrowHeld), -order.totalPaisa),
  ]);
}

/** Claim window passed (or dispute resolved for the seller): distribute the held total. */
export function released(order: OrderMoney): Line[] {
  assertConsistent(order);
  const lines: Line[] = [line(platform(ACCOUNT.escrowHeld), order.totalPaisa)];
  for (const item of order.items) {
    const consignorShare =
      item.consignorId && item.consignorShareBps
        ? Math.round((item.pricePaisa * item.consignorShareBps) / 10_000)
        : 0;
    if (consignorShare) lines.push(line(owned(ACCOUNT.consignorPayable, item.consignorId!), -consignorShare));
    lines.push(line(owned(ACCOUNT.sellerPayable, order.sellerId), -(item.pricePaisa - consignorShare)));
  }
  lines.push(line(platform(ACCOUNT.platformRevenue), -order.protectionFeePaisa));
  lines.push(line(courierAccount(order, ACCOUNT.deliveryPayable), -order.deliveryFeePaisa));
  lines.push(line(platform(ACCOUNT.promoExpense), order.platformDiscountPaisa ?? 0));
  return compact(lines);
}

/**
 * Buyer refunded in full ("money back if it doesn't match the clip"). If a courier
 * already carried the parcel, its fee is still owed and the platform absorbs it.
 */
export function refundIssued(order: OrderMoney, opts: { courierUsed: boolean }): Line[] {
  assertConsistent(order);
  const lines = [
    line(platform(ACCOUNT.escrowHeld), order.totalPaisa),
    line(platform(ACCOUNT.pspClearing), -order.totalPaisa),
  ];
  if (opts.courierUsed && order.deliveryFeePaisa > 0) {
    lines.push(
      line(platform(ACCOUNT.courierCosts), order.deliveryFeePaisa),
      line(courierAccount(order, ACCOUNT.deliveryPayable), -order.deliveryFeePaisa),
    );
  }
  return compact(lines);
}

export function payoutSent(input: { payee: AccountRef; amountPaisa: number }): Line[] {
  return compact([
    line(input.payee, input.amountPaisa),
    line(platform(ACCOUNT.pspClearing), -input.amountPaisa),
  ]);
}

/** Courier remits COD cash minus its delivery/COD charges. */
export function codRemitted(input: {
  courier: string;
  collectedPaisa: number;
  deductionPaisa: number;
}): Line[] {
  return compact([
    line(platform(ACCOUNT.bankClearing), input.collectedPaisa - input.deductionPaisa),
    line(owned(ACCOUNT.deliveryPayable, input.courier), input.deductionPaisa),
    line(owned(ACCOUNT.courierCodReceivable, input.courier), -input.collectedPaisa),
  ]);
}
