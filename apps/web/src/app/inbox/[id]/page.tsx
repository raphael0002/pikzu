'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import Link from 'next/link';
import { Fragment, use, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import posthog from 'posthog-js';
import { Alert, Button, Page } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import type { Me } from '@/lib/types';

interface Message {
  id: string;
  senderUserId: string;
  kind: 'text' | 'offer' | 'system';
  body: string;
  wasMasked: boolean;
  offerId: string | null;
  clientId?: string | null;
  createdAt: string;
}

interface Thread {
  items: Message[];
  counterpartReadAt: string | null;
  counterpartDeliveredAt: string | null;
}

/** Chat times are Nepal time for everyone (stored UTC). */
const ZONE = 'Asia/Kathmandu';
const dayKey = (iso: string) => new Date(iso).toLocaleDateString('en-CA', { timeZone: ZONE });
const clock = (iso: string) =>
  new Date(iso).toLocaleTimeString('en-US', { timeZone: ZONE, hour: 'numeric', minute: '2-digit' });

function dayLabel(iso: string): string {
  const today = dayKey(new Date().toISOString());
  const yesterday = dayKey(new Date(Date.now() - 86_400_000).toISOString());
  const key = dayKey(iso);
  if (key === today) return 'Today';
  if (key === yesterday) return 'Yesterday';
  return new Date(iso).toLocaleDateString('en-GB', {
    timeZone: ZONE,
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
}

type Tick = 'sent' | 'delivered' | 'read';
function tickFor(m: Message, readAt: string | null, deliveredAt: string | null): Tick {
  const at = new Date(m.createdAt).getTime();
  if (readAt && new Date(readAt).getTime() >= at) return 'read';
  if (deliveredAt && new Date(deliveredAt).getTime() >= at) return 'delivered';
  return 'sent';
}

function TickMark({ tick }: { tick: Tick }) {
  const label = tick === 'read' ? 'Seen' : tick === 'delivered' ? 'Delivered' : 'Sent';
  return (
    <span
      aria-label={label}
      title={label}
      className={clsx('ml-1', tick === 'read' ? 'text-[#6E56CF] font-semibold' : 'opacity-70')}
    >
      {tick === 'sent' ? '✓' : '✓✓'}
    </span>
  );
}

export default function ThreadPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const queryClient = useQueryClient();
  const me = useQuery({ queryKey: ['me'], queryFn: () => api<Me>('/me') });
  const thread = useQuery({
    queryKey: ['thread', id],
    queryFn: () => api<Thread>(`/conversations/${id}/messages`),
  });
  const [text, setText] = useState('');
  const [notice, setNotice] = useState<string>();
  const bottom = useRef<HTMLDivElement>(null);
  const lastRead = useRef<string | null>(null);

  // Live updates over Server-Sent Events (messages, offers, read and delivery receipts).
  useEffect(() => {
    const source = new EventSource('/v1/conversations/stream', { withCredentials: true });
    source.onmessage = (event) => {
      const data = JSON.parse(String(event.data)) as { conversationId?: string };
      if (data.conversationId === id) void queryClient.invalidateQueries({ queryKey: ['thread', id] });
    };
    return () => source.close();
  }, [id, queryClient]);

  const items = useMemo(() => thread.data?.items ?? [], [thread.data]);
  const myId = me.data?.id;

  // Seen: ack the newest message from the other side while this tab is visible.
  useEffect(() => {
    const newest = [...items].reverse().find((m) => m.senderUserId !== myId);
    if (!newest || !myId || document.visibilityState !== 'visible' || lastRead.current === newest.createdAt)
      return;
    lastRead.current = newest.createdAt;
    void api(`/conversations/${id}/read`, { method: 'POST', json: { upTo: newest.createdAt } }).catch(
      () => undefined,
    );
  }, [items, myId, id]);

  useEffect(() => bottom.current?.scrollIntoView({ block: 'end' }), [items.length]);

  // Only the latest offer from the other side can still be answered.
  const actionableOffer = useMemo(() => {
    const latest = [...items].reverse().find((m) => m.offerId && (m.kind === 'offer' || m.kind === 'system'));
    return latest && latest.kind === 'offer' && latest.senderUserId !== myId ? latest.offerId : null;
  }, [items, myId]);

  const refresh = () => queryClient.invalidateQueries({ queryKey: ['thread', id] });
  const send = useMutation({
    // A client id makes a retried send idempotent on the server.
    mutationFn: (body: string) =>
      api<{ notice?: string }>(`/conversations/${id}/messages`, {
        method: 'POST',
        json: { body, clientId: crypto.randomUUID() },
      }),
    onSuccess: (res) => {
      posthog.capture('message_sent');
      setText('');
      setNotice(res.notice);
      void refresh();
    },
  });
  const act = useMutation({
    mutationFn: ({ offerId, action }: { offerId: string; action: 'accept' | 'decline' }) =>
      api(`/offers/${offerId}/${action}`, { method: 'POST' }),
    onSuccess: (_data, { action }) => {
      posthog.capture('offer_responded', { offer_action: action });
      void refresh();
    },
  });

  const submit = (e: FormEvent) => {
    e.preventDefault();
    if (text.trim()) send.mutate(text.trim());
  };

  return (
    <Page title="Chat">
      <Link href="/inbox" className="text-sm text-muted underline">
        ← All messages
      </Link>
      <ol className="space-y-1.5" aria-live="polite">
        {items.map((m, i) => {
          const mine = m.senderUserId === myId;
          const newDay = i === 0 || dayKey(items[i - 1]!.createdAt) !== dayKey(m.createdAt);
          return (
            <Fragment key={m.id}>
              {newDay && (
                <li className="flex justify-center py-2" aria-label={dayLabel(m.createdAt)}>
                  <span className="rounded-full bg-surface-2 px-3 py-0.5 text-xs text-muted">
                    {dayLabel(m.createdAt)}
                  </span>
                </li>
              )}
              {m.kind === 'system' ? (
                <li className="py-1 text-center text-xs text-muted">{m.body}</li>
              ) : (
                <li className={clsx('flex', mine ? 'justify-end' : 'justify-start')}>
                  <div
                    className={clsx(
                      'max-w-[78%] break-words rounded-card px-3 py-2 text-sm',
                      m.kind === 'offer'
                        ? 'bg-accent text-accent-ink'
                        : mine
                          ? 'bg-text text-bg'
                          : 'bg-surface',
                    )}
                  >
                    {m.kind === 'offer' && <div className="text-xs font-semibold">Offer</div>}
                    <div className="whitespace-pre-wrap">{m.body}</div>
                    {m.wasMasked && (
                      <div className="mt-1 text-xs opacity-70">
                        Contact details were hidden for your safety.
                      </div>
                    )}
                    <div className="mt-1 flex justify-end text-[11px] opacity-70">
                      <time dateTime={m.createdAt}>{clock(m.createdAt)}</time>
                      {mine && (
                        <TickMark
                          tick={tickFor(
                            m,
                            thread.data?.counterpartReadAt ?? null,
                            thread.data?.counterpartDeliveredAt ?? null,
                          )}
                        />
                      )}
                    </div>
                    {m.offerId && m.offerId === actionableOffer && (
                      <div className="mt-2 flex gap-2">
                        <Button
                          onClick={() => act.mutate({ offerId: m.offerId!, action: 'accept' })}
                          disabled={act.isPending}
                        >
                          Accept
                        </Button>
                        <Button
                          variant="secondary"
                          onClick={() => act.mutate({ offerId: m.offerId!, action: 'decline' })}
                          disabled={act.isPending}
                        >
                          Decline
                        </Button>
                      </div>
                    )}
                  </div>
                </li>
              )}
            </Fragment>
          );
        })}
      </ol>
      <div ref={bottom} />
      {notice && <Alert>{notice}</Alert>}
      {(send.isError || act.isError) && <Alert tone="error">{errorMessage(send.error ?? act.error)}</Alert>}
      <form onSubmit={submit} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          placeholder="Ask about size, condition…"
          className="tap flex-1 rounded-card border border-border bg-surface px-3 outline-none"
          aria-label="Message"
          maxLength={1000}
        />
        <Button type="submit" disabled={send.isPending}>
          Send
        </Button>
      </form>
      <p className="text-xs text-muted">
        Agreed a price? Check out at the accepted offer within 24 hours. Pay in Pikzu to stay protected.
      </p>
    </Page>
  );
}
