export const PAYMENT_METHODS = ['esewa', 'khalti', 'connectips', 'cod'] as const;
export type PaymentMethod = (typeof PAYMENT_METHODS)[number];
export const ONLINE_PAYMENT_METHODS = ['esewa', 'khalti', 'connectips'] as const;
export type OnlinePaymentMethod = (typeof ONLINE_PAYMENT_METHODS)[number];

export const ORDER_STATES = [
  'CREATED',
  'PAYMENT_PENDING',
  'PAID_HELD',
  'READY_FOR_PICKUP',
  'IN_TRANSIT',
  'DELIVERED',
  'RELEASED',
  'DISPUTED',
  'REFUNDED',
  'CANCELLED',
] as const;
export type OrderState = (typeof ORDER_STATES)[number];

export const TERMINAL_ORDER_STATES: readonly OrderState[] = ['RELEASED', 'REFUNDED', 'CANCELLED'];

export const ORDER_EVENTS = [
  'START_PAYMENT',
  'PAYMENT_CONFIRMED',
  'PAYMENT_EXPIRED',
  'BUYER_CANCEL',
  'SELLER_CANCEL',
  'COURIER_BOOKED',
  'PICKED_UP',
  'DELIVERED',
  'DELIVERY_FAILED',
  'RELEASE',
  'OPEN_DISPUTE',
  'RESOLVE_REFUND',
  'RESOLVE_RELEASE',
] as const;
export type OrderEvent = (typeof ORDER_EVENTS)[number];

type Rail = 'online' | 'cod';
type Target = OrderState | Partial<Record<Rail, OrderState>>;

/**
 * Transition table. A plain state applies to both rails; a record restricts or
 * splits the outcome per rail (prepaid refunds money, COD just cancels).
 */
const TRANSITIONS: Partial<Record<OrderState, Partial<Record<OrderEvent, Target>>>> = {
  CREATED: {
    START_PAYMENT: { online: 'PAYMENT_PENDING' },
    PAYMENT_EXPIRED: { online: 'CANCELLED' },
    // COD skips payment: the seller books the courier straight from CREATED.
    COURIER_BOOKED: { cod: 'READY_FOR_PICKUP' },
    BUYER_CANCEL: 'CANCELLED',
  },
  PAYMENT_PENDING: {
    PAYMENT_CONFIRMED: { online: 'PAID_HELD' },
    PAYMENT_EXPIRED: { online: 'CANCELLED' },
    BUYER_CANCEL: { online: 'CANCELLED' },
  },
  PAID_HELD: {
    COURIER_BOOKED: { online: 'READY_FOR_PICKUP' },
    SELLER_CANCEL: { online: 'REFUNDED' },
  },
  READY_FOR_PICKUP: {
    PICKED_UP: 'IN_TRANSIT',
    SELLER_CANCEL: { online: 'REFUNDED', cod: 'CANCELLED' },
    BUYER_CANCEL: { cod: 'CANCELLED' },
  },
  IN_TRANSIT: {
    DELIVERED: 'DELIVERED',
    DELIVERY_FAILED: { online: 'REFUNDED', cod: 'CANCELLED' },
  },
  DELIVERED: {
    RELEASE: 'RELEASED',
    OPEN_DISPUTE: 'DISPUTED',
  },
  DISPUTED: {
    RESOLVE_REFUND: 'REFUNDED',
    RESOLVE_RELEASE: 'RELEASED',
  },
};

export class InvalidOrderTransitionError extends Error {
  constructor(
    readonly from: OrderState,
    readonly event: OrderEvent,
    readonly paymentMethod: PaymentMethod,
  ) {
    super(`Order cannot handle ${event} in state ${from} (${paymentMethod})`);
    this.name = 'InvalidOrderTransitionError';
  }
}

export interface OrderStateContext {
  state: OrderState;
  paymentMethod: PaymentMethod;
}

function resolve({ state, paymentMethod }: OrderStateContext, event: OrderEvent): OrderState | undefined {
  const target = TRANSITIONS[state]?.[event];
  if (target === undefined || typeof target === 'string') return target;
  return target[paymentMethod === 'cod' ? 'cod' : 'online'];
}

export function canTransition(ctx: OrderStateContext, event: OrderEvent): boolean {
  return resolve(ctx, event) !== undefined;
}

export function nextOrderState(ctx: OrderStateContext, event: OrderEvent): OrderState {
  const next = resolve(ctx, event);
  if (!next) throw new InvalidOrderTransitionError(ctx.state, event, ctx.paymentMethod);
  return next;
}

export function isTerminalOrderState(state: OrderState): boolean {
  return TERMINAL_ORDER_STATES.includes(state);
}
