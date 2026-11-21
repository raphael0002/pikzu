/** Chat shapes and pure helpers (ChatScreens.kt parity). */

export interface ChatMessage {
  id: string;
  senderUserId: string;
  kind: 'text' | 'offer' | 'system';
  body: string;
  wasMasked: boolean;
  attachments?: string[];
  offerId: string | null;
  clientId?: string | null;
  createdAt: string;
  /** Client-only: optimistic send state. */
  pending?: 'sending' | 'failed';
}

export interface ChatThread {
  items: ChatMessage[];
  nextBefore: string | null;
  counterpartReadAt: string | null;
  counterpartDeliveredAt: string | null;
}

export interface Conversation {
  id: string;
  role: 'buyer' | 'seller';
  listing: { id: string; title: string; pricePaisa: number; status: string; poster: string | null };
  counterpart: { name: string; handle?: string };
  counterpartUserId: string;
  lastMessage: {
    body: string;
    kind?: string;
    senderUserId?: string;
    attachments?: string[];
    createdAt: string;
  } | null;
  lastMessageAt: string;
  archived: boolean;
  muted: boolean;
  unreadCount: number;
}

export const QUICK_REPLIES = [
  'Is this still available?',
  "What's your best price?",
  'Can you show the flaws?',
  'When can you ship?',
];

export const REPORT_REASONS: [string, string][] = [
  ['scam', 'Scam or fraud'],
  ['harassment', 'Harassment'],
  ['counterfeit', 'Counterfeit item'],
  ['misleading', 'Misleading'],
  ['other', 'Something else'],
];

/** Chat times are Nepal time for everyone (stored UTC). */
const ZONE = 'Asia/Kathmandu';
export const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: ZONE });
export const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { timeZone: ZONE, hour: 'numeric', minute: '2-digit' });

export function dayLabel(iso: string, now = Date.now()): string {
  const key = dayKey(iso);
  if (key === dayKey(new Date(now).toISOString())) return 'Today';
  if (key === dayKey(new Date(now - 86_400_000).toISOString())) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-GB', {
    timeZone: ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

/** Inbox row time: clock today, weekday this week, else a date. */
export function inboxTime(iso: string, now = Date.now()): string {
  if (dayKey(iso) === dayKey(new Date(now).toISOString())) return clock(iso);
  if (now - new Date(iso).getTime() < 6 * 86_400_000)
    return new Date(iso).toLocaleDateString('en-GB', { timeZone: ZONE, weekday: 'short' });
  return new Date(iso).toLocaleDateString('en-GB', { timeZone: ZONE, day: 'numeric', month: 'short' });
}

export type Tick = 'sending' | 'failed' | 'sent' | 'delivered' | 'read';
export function tickFor(m: ChatMessage, readAt: string | null, deliveredAt: string | null): Tick {
  if (m.pending) return m.pending;
  const at = new Date(m.createdAt).getTime();
  if (readAt && new Date(readAt).getTime() >= at) return 'read';
  if (deliveredAt && new Date(deliveredAt).getTime() >= at) return 'delivered';
  return 'sent';
}

/** Messages from the same sender within 5 minutes form a burst (tighter spacing, one time). */
export function sameBurst(a: ChatMessage | undefined, b: ChatMessage): boolean {
  return (
    !!a &&
    a.kind !== 'system' &&
    b.kind !== 'system' &&
    a.senderUserId === b.senderUserId &&
    dayKey(a.createdAt) === dayKey(b.createdAt) &&
    new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime() < 5 * 60_000
  );
}

/** "You: …", "Photo", "Shared an item" previews for the inbox. */
export function preview(c: Conversation, myId: string | undefined): string {
  const m = c.lastMessage;
  if (!m) return 'No messages yet';
  const mine = myId && m.senderUserId === myId ? 'You: ' : '';
  if (m.attachments?.length && !m.body) return `${mine}Photo`;
  if (itemLinks(m.body).length) return `${mine}Shared an item`;
  return `${mine}${m.body}`;
}

/** Pikzu item links inside a message (/@shop/item), for product cards. */
export function itemLinks(body: string): { handle: string; slug: string }[] {
  const out: { handle: string; slug: string }[] = [];
  for (const m of body.matchAll(/(?:https?:\/\/[^\s/]+)?\/@([a-zA-Z0-9_]{3,24})\/([a-z0-9-]{3,120})/g)) {
    out.push({ handle: m[1]!, slug: m[2]! });
  }
  return out.slice(0, 2);
}

/** "Accepted Rs 1,200. Check out within 24 hours." → "Rs 1,200". */
export function acceptedAmount(body: string): string | null {
  return /^Accepted (Rs [\d,]+)/.exec(body)?.[1] ?? null;
}
