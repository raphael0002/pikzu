import {
  BadgeCheck,
  Ban,
  Bell,
  CircleDollarSign,
  LifeBuoy,
  MessageCircle,
  Package,
  PackageCheck,
  ShieldAlert,
  Tag,
  Truck,
  Undo2,
  type LucideIcon,
} from 'lucide-react';
import type { AppNotification } from './types';

/** Deep link for a notification, same targets as the app (order/, chat/, listing/, ticket/). */
export function notificationHref(n: Pick<AppNotification, 'data'>): string | null {
  const d = (n.data ?? {}) as Record<string, string | undefined>;
  if (d.orderId) return `/orders/${d.orderId}`;
  if (d.conversationId) return `/inbox/${d.conversationId}`;
  if (d.ticketId) return `/help?ticket=${d.ticketId}`;
  if (d.listingId) return `/listings/${d.listingId}`;
  if (d.handle) return `/@${d.handle}`;
  return null;
}

const ICONS: [string, LucideIcon][] = [
  ['message', MessageCircle],
  ['order.paid', CircleDollarSign],
  ['order.confirmed', CircleDollarSign],
  ['order.shipping', Package],
  ['order.in_transit', Truck],
  ['order.delivered', PackageCheck],
  ['order.released', BadgeCheck],
  ['order.refunded', Undo2],
  ['order.cancelled', Ban],
  ['dispute', ShieldAlert],
  ['kyc', BadgeCheck],
  ['ticket', LifeBuoy],
  ['support', LifeBuoy],
  ['listing', Tag],
];

export function notificationIcon(type: string): LucideIcon {
  return ICONS.find(([prefix]) => type.startsWith(prefix))?.[1] ?? Bell;
}

/** "now", "5m", "3h", "2d", then a date. */
export function relativeTime(iso: string, now = Date.now()): string {
  const s = Math.max(0, Math.round((now - new Date(iso).getTime()) / 1000));
  if (s < 60) return 'now';
  if (s < 3600) return `${Math.floor(s / 60)}m`;
  if (s < 86_400) return `${Math.floor(s / 3600)}h`;
  if (s < 7 * 86_400) return `${Math.floor(s / 86_400)}d`;
  return new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' });
}

/** Today / This week / Earlier (Kathmandu-agnostic: the viewer's local day). */
export function groupByAge<T extends { createdAt: string }>(items: T[], now = new Date()): [string, T[]][] {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const week = start.getTime() - 6 * 86_400_000;
  const groups: Record<string, T[]> = { Today: [], 'This week': [], Earlier: [] };
  for (const item of items) {
    const t = new Date(item.createdAt).getTime();
    groups[t >= start.getTime() ? 'Today' : t >= week ? 'This week' : 'Earlier']!.push(item);
  }
  return Object.entries(groups).filter(([, v]) => v.length > 0);
}
