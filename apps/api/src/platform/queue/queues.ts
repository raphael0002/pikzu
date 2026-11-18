/**
 * BullMQ queue names. Jobs only trigger work; PostgreSQL holds the state and a sweeper
 * re-checks anything overdue, so a lost job delays work but never loses it.
 */
export const QUEUE = {
  media: 'media',
  orders: 'orders',
  payments: 'payments',
  logistics: 'logistics',
  notifications: 'notifications',
  catalog: 'catalog',
} as const;
export type QueueName = (typeof QUEUE)[keyof typeof QUEUE];
