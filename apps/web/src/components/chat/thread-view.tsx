'use client';

import { formatNpr } from '@pikzu/contracts';
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  AlertCircle,
  Archive,
  ArrowDown,
  ArrowLeft,
  Ban,
  BellOff,
  Check,
  CheckCheck,
  Clock,
  Flag,
  ImagePlus,
  MoreVertical,
  Paperclip,
  RotateCw,
  SendHorizontal,
  ShieldCheck,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Fragment, useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { api, errorMessage } from '@/lib/api';
import {
  QUICK_REPLIES,
  REPORT_REASONS,
  acceptedAmount,
  clock,
  dayKey,
  dayLabel,
  itemLinks,
  sameBurst,
  tickFor,
  type ChatMessage,
  type ChatThread,
  type Conversation,
  type Tick,
} from '@/lib/chat';
import { useMe } from '@/lib/hooks';
import { askPushAfter } from '@/lib/push';
import type { ListingCard } from '@/lib/types';
import { uploadImage } from '@/lib/upload';
import { Price } from '../price';
import {
  Avatar,
  Button,
  ButtonLink,
  Chip,
  Confirm,
  Field,
  IconButton,
  Img,
  MenuDivider,
  MenuItem,
  Popover,
  Sheet,
  Skeleton,
  useToast,
} from '../ui';
import { PhotoViewer } from '../watch/photo-viewer';
import { useInbox } from './inbox-list';

/** Live stream with exponential backoff (1 → 30 s); returns whether it is connected. */
function useChatStream(onEvent: (e: { type: string; conversationId?: string }) => void) {
  const [live, setLive] = useState(false);
  const handler = useRef(onEvent);
  handler.current = onEvent;
  useEffect(() => {
    let source: EventSource | null = null;
    let delay = 1000;
    let timer: ReturnType<typeof setTimeout> | null = null;
    let stopped = false;
    const connect = () => {
      source = new EventSource('/v1/conversations/stream', { withCredentials: true });
      source.onopen = () => {
        delay = 1000;
        setLive(true);
      };
      source.onmessage = (e) => {
        try {
          handler.current(JSON.parse(String(e.data)));
        } catch {
          // Heartbeats and malformed frames are ignored.
        }
      };
      source.onerror = () => {
        setLive(false);
        source?.close();
        if (stopped) return;
        timer = setTimeout(connect, delay);
        delay = Math.min(delay * 2, 30_000);
      };
    };
    connect();
    return () => {
      stopped = true;
      source?.close();
      if (timer) clearTimeout(timer);
    };
  }, []);
  return live;
}

/**
 * A chat thread (§6.11, ChatScreens.kt): pinned item, typing, day chips and 5-minute bursts,
 * ticks with failed → tap to retry, offers (Accept / Counter / Decline, then "Buy at Rs X"),
 * product cards for shared items, photo grids, quick replies, photos and item sharing,
 * older pages near the top and a jump-to-latest button. Archive / Mute / Delete / Report /
 * Block live in the ⋮ menu.
 */
export function ThreadView({ id }: { id: string }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const myId = me.data?.id;
  const inbox = useInbox(false);
  const archivedInbox = useInbox(true);
  const convo = useMemo(
    () => [...(inbox.data ?? []), ...(archivedInbox.data ?? [])].find((c) => c.id === id),
    [inbox.data, archivedInbox.data, id],
  );

  const [typing, setTyping] = useState(false);
  const typingTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const live = useChatStream((e) => {
    if (e.conversationId !== id) return;
    if (e.type === 'typing') {
      setTyping(true);
      if (typingTimer.current) clearTimeout(typingTimer.current);
      typingTimer.current = setTimeout(() => setTyping(false), 4000);
      return;
    }
    if (e.type === 'message' || e.type === 'offer') {
      setTyping(false);
      void api(`/conversations/${id}/delivered`, { method: 'POST' }).catch(() => undefined);
    }
    void qc.invalidateQueries({ queryKey: ['thread', id] });
    void qc.invalidateQueries({ queryKey: ['inbox'] });
  });

  const thread = useInfiniteQuery({
    queryKey: ['thread', id],
    initialPageParam: undefined as string | undefined,
    queryFn: ({ pageParam }) =>
      api<ChatThread>(
        `/conversations/${id}/messages${pageParam ? `?before=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.nextBefore ?? undefined,
    refetchInterval: live ? false : 15_000,
  });
  const newest = thread.data?.pages[0];
  const [local, setLocal] = useState<ChatMessage[]>([]);
  const server = useMemo(
    () => [...(thread.data?.pages ?? [])].reverse().flatMap((p) => p.items),
    [thread.data],
  );
  const items = useMemo(() => {
    const known = new Set(server.map((m) => m.clientId).filter(Boolean));
    return [...server, ...local.filter((m) => !known.has(m.clientId))];
  }, [server, local]);

  // Seen: ack the newest incoming message while visible.
  const lastRead = useRef<string | null>(null);
  useEffect(() => {
    const incoming = [...server].reverse().find((m) => m.senderUserId !== myId);
    if (
      !incoming ||
      !myId ||
      document.visibilityState !== 'visible' ||
      lastRead.current === incoming.createdAt
    )
      return;
    lastRead.current = incoming.createdAt;
    void api(`/conversations/${id}/read`, { method: 'POST', json: { upTo: incoming.createdAt } })
      .then(() => qc.invalidateQueries({ queryKey: ['badges'] }))
      .catch(() => undefined);
  }, [server, myId, id, qc]);

  // Scroll: stick to the bottom unless the reader scrolled up; count unseen meanwhile.
  const scroller = useRef<HTMLDivElement>(null);
  const atBottom = useRef(true);
  const [unseen, setUnseen] = useState(0);
  const prevCount = useRef(0);
  const prevHeight = useRef(0);
  useEffect(() => {
    const el = scroller.current;
    if (!el) return;
    const added = items.length - prevCount.current;
    if (prevCount.current === 0 || atBottom.current) {
      el.scrollTop = el.scrollHeight;
      setUnseen(0);
    } else if (added > 0 && el.scrollHeight - prevHeight.current > 0 && el.scrollTop < 200) {
      // Older page prepended: keep the reader's place.
      el.scrollTop += el.scrollHeight - prevHeight.current;
    } else if (added > 0) {
      setUnseen((n) => n + added);
    }
    prevCount.current = items.length;
    prevHeight.current = el.scrollHeight;
  }, [items.length]);

  const onScroll = () => {
    const el = scroller.current;
    if (!el) return;
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80;
    if (atBottom.current) setUnseen(0);
    if (el.scrollTop < 120 && thread.hasNextPage && !thread.isFetchingNextPage) void thread.fetchNextPage();
  };
  const toLatest = () => {
    scroller.current?.scrollTo({ top: scroller.current.scrollHeight, behavior: 'smooth' });
    setUnseen(0);
  };

  // Sending with optimistic bubbles and retry.
  const sendRaw = useCallback(
    async (m: ChatMessage) => {
      try {
        const res = await api<{ notice?: string }>(`/conversations/${id}/messages`, {
          method: 'POST',
          json: { body: m.body, clientId: m.clientId, attachments: m.attachments ?? [] },
        });
        if (res?.notice) toast({ message: res.notice });
        askPushAfter('chat');
        await qc.invalidateQueries({ queryKey: ['thread', id] });
        setLocal((all) => all.filter((x) => x.clientId !== m.clientId));
        void qc.invalidateQueries({ queryKey: ['inbox'] });
      } catch (e) {
        setLocal((all) => all.map((x) => (x.clientId === m.clientId ? { ...x, pending: 'failed' } : x)));
        toast({ message: errorMessage(e), tone: 'error' });
      }
    },
    [id, qc, toast],
  );
  const send = (body: string, attachments: string[] = []) => {
    if (!myId || (!body.trim() && !attachments.length)) return;
    const m: ChatMessage = {
      id: `local-${crypto.randomUUID()}`,
      clientId: crypto.randomUUID(),
      senderUserId: myId,
      kind: 'text',
      body: body.trim(),
      attachments,
      wasMasked: false,
      offerId: null,
      createdAt: new Date().toISOString(),
      pending: 'sending',
    };
    atBottom.current = true;
    setLocal((all) => [...all, m]);
    void sendRaw(m);
  };
  const retry = (m: ChatMessage) => {
    setLocal((all) => all.map((x) => (x.clientId === m.clientId ? { ...x, pending: 'sending' } : x)));
    void sendRaw({ ...m, pending: 'sending' });
  };

  // Offers.
  const actionableOffer = useMemo(() => {
    const latest = [...server]
      .reverse()
      .find((m) => m.offerId && (m.kind === 'offer' || m.kind === 'system'));
    return latest && latest.kind === 'offer' && latest.senderUserId !== myId ? latest.offerId : null;
  }, [server, myId]);
  const [accepting, setAccepting] = useState<string | null>(null);
  const [countering, setCountering] = useState<string | null>(null);
  const offer = useMutation({
    mutationFn: ({
      offerId,
      action,
      amountPaisa,
    }: {
      offerId: string;
      action: 'accept' | 'decline' | 'counter';
      amountPaisa?: number;
    }) =>
      api(`/offers/${offerId}/${action}`, {
        method: 'POST',
        ...(amountPaisa ? { json: { amountPaisa } } : {}),
      }),
    onSuccess: () => {
      setAccepting(null);
      setCountering(null);
      void qc.invalidateQueries({ queryKey: ['thread', id] });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  const counterpart = convo
    ? convo.counterpart.handle
      ? `@${convo.counterpart.handle}`
      : convo.counterpart.name
    : '';

  return (
    <div className="flex h-full min-h-0 flex-col">
      <ThreadHeader convo={convo} name={counterpart} typing={typing} onGone={() => router.push('/inbox')} />
      {convo && <PinnedItem convo={convo} />}

      <div
        ref={scroller}
        onScroll={onScroll}
        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain px-3 py-3 sm:px-5"
      >
        {thread.isFetchingNextPage && (
          <p className="py-2 text-center text-body-s text-muted">Loading earlier messages…</p>
        )}
        <p className="mx-auto mb-4 flex max-w-md items-start gap-2 rounded-2xl bg-protected/10 px-3.5 py-2.5 text-body-s text-protected">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
          Pay inside Pikzu to stay protected. Phone numbers and links to other apps are hidden.
        </p>
        {thread.isPending ? (
          <div className="space-y-3">
            {[60, 40, 70, 30].map((w, i) => (
              <Skeleton
                key={i}
                className={clsx('h-10 rounded-2xl', i % 2 ? 'ml-auto' : '')}
                style={{ width: `${w}%` }}
              />
            ))}
          </div>
        ) : (
          <ol aria-live="polite" className="space-y-0.5">
            {items.map((m, i) => {
              const prev = items[i - 1];
              const next = items[i + 1];
              const mine = m.senderUserId === myId;
              const newDay = !prev || dayKey(prev.createdAt) !== dayKey(m.createdAt);
              const burstStart = !sameBurst(prev, m) || newDay;
              const burstEnd = !next || !sameBurst(m, next);
              return (
                <Fragment key={m.clientId ?? m.id}>
                  {newDay && (
                    <li className="sticky top-0 z-10 flex justify-center py-2">
                      <span className="acrylic rounded-full px-3 py-0.5 text-label text-muted shadow-e1">
                        {dayLabel(m.createdAt)}
                      </span>
                    </li>
                  )}
                  {m.kind === 'system' ? (
                    <SystemLine m={m} convo={convo} />
                  ) : (
                    <Bubble
                      m={m}
                      mine={mine}
                      first={burstStart}
                      last={burstEnd}
                      tick={
                        mine
                          ? tickFor(
                              m,
                              newest?.counterpartReadAt ?? null,
                              newest?.counterpartDeliveredAt ?? null,
                            )
                          : undefined
                      }
                      onRetry={() => retry(m)}
                      actions={
                        m.offerId && m.offerId === actionableOffer ? (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            <Button size="sm" onClick={() => setAccepting(m.offerId)}>
                              Accept
                            </Button>
                            <Button size="sm" variant="tonal" onClick={() => setCountering(m.offerId)}>
                              Counter
                            </Button>
                            <Button
                              size="sm"
                              variant="ghost"
                              loading={offer.isPending}
                              onClick={() => offer.mutate({ offerId: m.offerId!, action: 'decline' })}
                            >
                              Decline
                            </Button>
                          </div>
                        ) : null
                      }
                    />
                  )}
                </Fragment>
              );
            })}
            {typing && (
              <li
                className="flex animate-fade-in items-center gap-1.5 px-2 pt-2 text-body-s text-muted"
                aria-label={`${counterpart} is typing`}
              >
                <span className="flex gap-1 rounded-full bg-surface-2 px-3 py-2.5">
                  {[0, 1, 2].map((d) => (
                    <span
                      key={d}
                      className="size-1.5 animate-pulse rounded-full bg-muted"
                      style={{ animationDelay: `${d * 160}ms` }}
                    />
                  ))}
                </span>
              </li>
            )}
          </ol>
        )}
      </div>

      {unseen > 0 && (
        <div className="relative">
          <button
            type="button"
            onClick={toLatest}
            className="press absolute -top-14 left-1/2 flex h-10 -translate-x-1/2 animate-scale-in items-center gap-1.5 rounded-full bg-ink px-4 text-title-s text-white shadow-e3"
          >
            <ArrowDown size={16} aria-hidden /> {unseen} new
          </button>
        </div>
      )}

      <Composer conversationId={id} showQuick={server.length < 3} onSend={send} role={convo?.role} />

      <Confirm
        open={accepting !== null}
        onClose={() => setAccepting(null)}
        onConfirm={() => accepting && offer.mutate({ offerId: accepting, action: 'accept' })}
        loading={offer.isPending}
        title="Accept this offer?"
        body="The item is held for the buyer for 24 hours at this price."
        confirmLabel="Accept offer"
      />
      <CounterSheet
        open={countering !== null}
        onClose={() => setCountering(null)}
        loading={offer.isPending}
        onSubmit={(amountPaisa) =>
          countering && offer.mutate({ offerId: countering, action: 'counter', amountPaisa })
        }
      />
    </div>
  );
}

function ThreadHeader({
  convo,
  name,
  typing,
  onGone,
}: {
  convo?: Conversation;
  name: string;
  typing: boolean;
  onGone(): void;
}) {
  const qc = useQueryClient();
  const toast = useToast();
  const [confirm, setConfirm] = useState<'delete' | 'block' | null>(null);
  const [report, setReport] = useState(false);
  const settings = useMutation({
    mutationFn: (patch: { archived?: boolean; muted?: boolean }) =>
      api(`/conversations/${convo!.id}/settings`, { method: 'POST', json: patch }),
    onSuccess: (_d, patch) => {
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      toast({
        message:
          patch.archived !== undefined
            ? patch.archived
              ? 'Chat archived'
              : 'Moved back to your inbox'
            : patch.muted
              ? 'Muted'
              : 'Unmuted',
        tone: 'success',
      });
      if (patch.archived) onGone();
    },
  });
  const remove = useMutation({
    mutationFn: () => api(`/conversations/${convo!.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      void qc.invalidateQueries({ queryKey: ['inbox'] });
      toast({ message: 'Chat deleted for you' });
      onGone();
    },
  });
  const block = useMutation({
    mutationFn: () => api('/blocks', { method: 'POST', json: { userId: convo!.counterpartUserId } }),
    onSuccess: () => {
      toast({ message: `${name} is blocked` });
      setConfirm(null);
      onGone();
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  return (
    <header className="flex items-center gap-2 border-b border-border px-2 py-2 sm:px-4">
      <Link
        href="/inbox"
        aria-label="All messages"
        className="press flex size-11 items-center justify-center rounded-full hover:bg-surface-2 md:hidden"
      >
        <ArrowLeft size={20} aria-hidden />
      </Link>
      {convo ? (
        <>
          <Avatar name={name} size={40} />
          <div className="min-w-0 flex-1">
            {convo.counterpart.handle ? (
              <Link
                href={`/@${convo.counterpart.handle}`}
                className="block truncate text-title-m hover:underline"
              >
                {name}
              </Link>
            ) : (
              <p className="truncate text-title-m">{name}</p>
            )}
            <p className={clsx('text-body-s', typing ? 'text-secondary' : 'text-muted')}>
              {typing ? 'typing…' : convo.role === 'buyer' ? 'Seller' : 'Buyer'}
            </p>
          </div>
          <Popover
            label="Chat options"
            trigger={({ toggle, open: _open, ...aria }) => (
              <IconButton label="Chat options" onClick={toggle} {...aria}>
                <MoreVertical size={20} aria-hidden />
              </IconButton>
            )}
          >
            {(close) => (
              <>
                <MenuItem
                  icon={<Archive />}
                  onClick={() => {
                    close();
                    settings.mutate({ archived: !convo.archived });
                  }}
                >
                  {convo.archived ? 'Unarchive' : 'Archive'}
                </MenuItem>
                <MenuItem
                  icon={<BellOff />}
                  onClick={() => {
                    close();
                    settings.mutate({ muted: !convo.muted });
                  }}
                >
                  {convo.muted ? 'Unmute' : 'Mute'}
                </MenuItem>
                <MenuItem
                  icon={<Trash2 />}
                  onClick={() => {
                    close();
                    setConfirm('delete');
                  }}
                >
                  Delete for me
                </MenuItem>
                <MenuDivider />
                <MenuItem
                  icon={<Flag />}
                  danger
                  onClick={() => {
                    close();
                    setReport(true);
                  }}
                >
                  Report
                </MenuItem>
                <MenuItem
                  icon={<Ban />}
                  danger
                  onClick={() => {
                    close();
                    setConfirm('block');
                  }}
                >
                  Block {name}
                </MenuItem>
              </>
            )}
          </Popover>
        </>
      ) : (
        <div className="flex flex-1 items-center gap-3">
          <Skeleton className="size-10 rounded-full" />
          <Skeleton className="h-4 w-32" />
        </div>
      )}
      <Confirm
        open={confirm === 'delete'}
        onClose={() => setConfirm(null)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        danger
        title="Delete this chat for you?"
        body="It disappears from your inbox until a new message arrives. The other person keeps their copy."
        confirmLabel="Delete"
      />
      <Confirm
        open={confirm === 'block'}
        onClose={() => setConfirm(null)}
        onConfirm={() => block.mutate()}
        loading={block.isPending}
        danger
        title={`Block ${name}?`}
        body="They can't message you or see your listings. You can unblock them from Account → Security."
        confirmLabel="Block"
      />
      {convo && (
        <ReportSheet open={report} onClose={() => setReport(false)} userId={convo.counterpartUserId} />
      )}
    </header>
  );
}

function ReportSheet({ open, onClose, userId }: { open: boolean; onClose(): void; userId: string }) {
  const toast = useToast();
  const [reason, setReason] = useState<string | null>(null);
  const [details, setDetails] = useState('');
  const submit = useMutation({
    mutationFn: () =>
      api('/reports', {
        method: 'POST',
        json: { targetType: 'user', targetId: userId, reason, details: details || undefined },
      }),
    onSuccess: () => {
      toast({ message: 'Thanks. Our team will look at this.', tone: 'success' });
      onClose();
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Report this person"
      description="Reports are private. The other person isn't told who reported them."
      footer={
        <Button
          className="w-full"
          disabled={!reason}
          loading={submit.isPending}
          onClick={() => submit.mutate()}
        >
          Send report
        </Button>
      }
    >
      <div className="space-y-4">
        <div className="flex flex-wrap gap-2">
          {REPORT_REASONS.map(([value, label]) => (
            <Chip key={value} selected={reason === value} onClick={() => setReason(value)}>
              {label}
            </Chip>
          ))}
        </div>
        <Field
          label="Details (optional)"
          value={details}
          maxLength={500}
          onChange={(e) => setDetails(e.target.value)}
        />
      </div>
    </Sheet>
  );
}

function PinnedItem({ convo }: { convo: Conversation }) {
  const buyable = convo.role === 'buyer' && convo.listing.status === 'active';
  return (
    <div className="flex items-center gap-3 border-b border-border bg-surface/60 px-3 py-2 sm:px-5 xl:hidden">
      <span className="relative size-11 shrink-0 overflow-hidden rounded-md bg-surface-2">
        <Img src={convo.listing.poster} alt="" fill sizes="44px" className="object-cover" />
      </span>
      <span className="min-w-0 flex-1">
        <span className="block truncate text-title-s">{convo.listing.title}</span>
        <span className="block text-body-s text-muted tabular-nums">
          {formatNpr(convo.listing.pricePaisa)}
          {convo.listing.status !== 'active' && ` · ${convo.listing.status === 'sold' ? 'Sold' : 'Reserved'}`}
        </span>
      </span>
      <ButtonLink href={`/listings/${convo.listing.id}`} size="sm" variant="tonal">
        View
      </ButtonLink>
      {buyable && (
        <ButtonLink href={`/checkout/${convo.listing.id}`} size="sm">
          Buy
        </ButtonLink>
      )}
    </div>
  );
}

function SystemLine({ m, convo }: { m: ChatMessage; convo?: Conversation }) {
  const amount = acceptedAmount(m.body);
  return (
    <li className="flex flex-col items-center gap-2 py-2 text-center">
      <span className="rounded-full bg-surface-2 px-3 py-1 text-body-s text-muted">{m.body}</span>
      {amount && m.offerId && convo?.role === 'buyer' && (
        <ButtonLink
          href={`/checkout/${convo.listing.id}?offer=${m.offerId}`}
          size="sm"
          icon={<Tag size={16} aria-hidden />}
        >
          Buy at {amount}
        </ButtonLink>
      )}
    </li>
  );
}

function TickIcon({ tick, onRetry }: { tick: Tick; onRetry(): void }) {
  if (tick === 'failed')
    return (
      <button
        type="button"
        onClick={onRetry}
        className="inline-flex items-center gap-1 font-semibold text-danger"
      >
        <AlertCircle size={13} aria-hidden /> Failed · tap to retry
      </button>
    );
  const label = { sending: 'Sending', sent: 'Sent', delivered: 'Delivered', read: 'Seen' }[tick];
  const Icon = tick === 'sending' ? Clock : tick === 'sent' ? Check : CheckCheck;
  return <Icon size={14} aria-label={label} className={tick === 'read' ? 'text-sky' : undefined} />;
}

function Bubble({
  m,
  mine,
  first,
  last,
  tick,
  onRetry,
  actions,
}: {
  m: ChatMessage;
  mine: boolean;
  first: boolean;
  last: boolean;
  tick?: Tick;
  onRetry(): void;
  actions: React.ReactNode;
}) {
  const [viewer, setViewer] = useState<number | null>(null);
  const links = itemLinks(m.body);
  const offer = m.kind === 'offer';
  const photos = m.attachments ?? [];
  return (
    <li className={clsx('flex animate-rise-in', mine ? 'justify-end' : 'justify-start', first && 'pt-2')}>
      <div className={clsx('flex max-w-[82%] flex-col sm:max-w-[70%]', mine ? 'items-end' : 'items-start')}>
        {photos.length > 0 && (
          <div
            className={clsx(
              'mb-1 grid gap-1 overflow-hidden rounded-2xl',
              photos.length > 1 ? 'grid-cols-2' : 'grid-cols-1',
            )}
          >
            {photos.map((src, i) => (
              <button
                key={src}
                type="button"
                onClick={() => setViewer(i)}
                className="relative size-32 overflow-hidden bg-surface-2 sm:size-40"
              >
                <Img src={src} alt={`Photo ${i + 1}`} fill sizes="160px" className="object-cover" />
              </button>
            ))}
          </div>
        )}
        {(m.body || offer) && (
          <div
            className={clsx(
              'px-3.5 py-2 text-body-l',
              offer
                ? 'rounded-2xl bg-accent text-accent-ink'
                : mine
                  ? 'bg-chat-own text-white'
                  : 'bg-surface-2 text-text',
              !offer &&
                (mine
                  ? clsx(
                      'rounded-l-2xl',
                      first ? 'rounded-tr-2xl' : 'rounded-tr-md',
                      last ? 'rounded-br-2xl' : 'rounded-br-md',
                    )
                  : clsx(
                      'rounded-r-2xl',
                      first ? 'rounded-tl-2xl' : 'rounded-tl-md',
                      last ? 'rounded-bl-2xl' : 'rounded-bl-md',
                    )),
            )}
          >
            {offer && (
              <span className="mb-0.5 flex items-center gap-1 text-label uppercase opacity-80">
                <Tag size={12} aria-hidden /> Offer
              </span>
            )}
            <p className="whitespace-pre-wrap break-words">{m.body}</p>
            {m.wasMasked && (
              <p className="mt-1 text-body-s opacity-75">Some details were hidden for your safety.</p>
            )}
            {actions}
          </div>
        )}
        {links.map((l) => (
          <ItemCard key={`${l.handle}/${l.slug}`} handle={l.handle} slug={l.slug} />
        ))}
        {last && (
          <span className="mt-0.5 flex items-center gap-1 px-1 text-label font-normal text-muted">
            {clock(m.createdAt)}
            {tick && <TickIcon tick={tick} onRetry={onRetry} />}
          </span>
        )}
      </div>
      {viewer !== null && (
        <PhotoViewer images={photos} title="Chat photo" start={viewer} onClose={() => setViewer(null)} />
      )}
    </li>
  );
}

function ItemCard({ handle, slug }: { handle: string; slug: string }) {
  const q = useQuery({
    queryKey: ['listing-by-slug', handle, slug],
    queryFn: () => api<ListingCard>(`/shops/${handle}/listings/${slug}`),
    staleTime: 300_000,
  });
  if (q.isPending) return <Skeleton className="mt-1 h-20 w-64 rounded-2xl" />;
  if (!q.data) return null;
  const l = q.data;
  return (
    <div className="mt-1 flex w-72 max-w-full items-center gap-3 rounded-2xl bg-surface p-2 shadow-e1 ring-1 ring-border">
      <span className="relative size-16 shrink-0 overflow-hidden rounded-xl bg-surface-2">
        <Img src={l.cover ?? l.media?.poster} alt="" fill sizes="64px" className="object-cover" />
      </span>
      <span className="min-w-0 flex-1 space-y-1">
        <span className="block truncate text-title-s">{l.title}</span>
        <Price listing={l} size="sm" />
        <span className="flex gap-1.5">
          <ButtonLink href={`/@${handle}/${slug}`} size="sm" variant="tonal" className="!h-8 !px-3">
            View
          </ButtonLink>
          {l.status === 'active' && !l.seller.mine && (
            <ButtonLink href={`/checkout/${l.id}`} size="sm" className="!h-8 !px-3">
              Buy
            </ButtonLink>
          )}
        </span>
      </span>
    </div>
  );
}

function CounterSheet({
  open,
  onClose,
  onSubmit,
  loading,
}: {
  open: boolean;
  onClose(): void;
  onSubmit(paisa: number): void;
  loading: boolean;
}) {
  const [rupees, setRupees] = useState('');
  const amount = rupees ? Number(rupees) * 100 : 0;
  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Counter offer"
      description="Suggest your price. They can accept, decline or counter again."
      size="sm"
      footer={
        <Button className="w-full" disabled={amount <= 0} loading={loading} onClick={() => onSubmit(amount)}>
          Send counter{amount > 0 ? ` · ${formatNpr(amount)}` : ''}
        </Button>
      }
    >
      <Field
        label="Your price"
        prefix="Rs"
        inputMode="numeric"
        autoFocus
        value={rupees}
        onChange={(e) => setRupees(e.target.value.replace(/\D/g, '').slice(0, 9))}
      />
    </Sheet>
  );
}

function Composer({
  conversationId,
  showQuick,
  onSend,
  role,
}: {
  conversationId: string;
  showQuick: boolean;
  onSend(body: string, attachments?: string[]): void;
  role?: 'buyer' | 'seller';
}) {
  const toast = useToast();
  const [text, setText] = useState('');
  const [photos, setPhotos] = useState<{ url?: string; preview: string }[]>([]);
  const [uploading, setUploading] = useState(false);
  const [shareItem, setShareItem] = useState(false);
  const area = useRef<HTMLTextAreaElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const lastTyping = useRef(0);

  const ping = () => {
    const now = Date.now();
    if (now - lastTyping.current < 3000) return;
    lastTyping.current = now;
    void api(`/conversations/${conversationId}/typing`, { method: 'POST' }).catch(() => undefined);
  };
  const autosize = () => {
    const el = area.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(el.scrollHeight, 160)}px`;
  };
  const submit = () => {
    const ready = photos.filter((p) => p.url).map((p) => p.url!);
    if (!text.trim() && !ready.length) return;
    onSend(text, ready);
    setText('');
    setPhotos([]);
    requestAnimationFrame(autosize);
  };
  const onKey = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      submit();
    }
  };
  const addPhotos = async (files: FileList | null) => {
    if (!files?.length) return;
    const pick = [...files].slice(0, 4 - photos.length);
    const start = photos.length;
    setPhotos((p) => [...p, ...pick.map((f) => ({ preview: URL.createObjectURL(f) }))]);
    setUploading(true);
    try {
      const urls = await Promise.all(pick.map((f) => uploadImage(f, 'chat')));
      setPhotos((p) =>
        p.map((x, i) => (i >= start && i < start + urls.length ? { ...x, url: urls[i - start] } : x)),
      );
    } catch (e) {
      toast({ message: errorMessage(e), tone: 'error' });
      setPhotos((p) => p.slice(0, start));
    } finally {
      setUploading(false);
    }
  };

  const canSend = (text.trim().length > 0 || photos.some((p) => p.url)) && !uploading;
  return (
    <div className="border-t border-border bg-bg px-3 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2 sm:px-5">
      {showQuick && (
        <div className="scrollbar-none -mx-3 mb-2 flex gap-2 overflow-x-auto px-3 sm:-mx-5 sm:px-5">
          {(role === 'seller'
            ? ['Yes, it’s available', 'I can do a small discount', 'I can ship today']
            : QUICK_REPLIES
          ).map((r) => (
            <Chip key={r} onClick={() => onSend(r)}>
              {r}
            </Chip>
          ))}
        </div>
      )}
      {photos.length > 0 && (
        <div className="mb-2 flex gap-2">
          {photos.map((p, i) => (
            <span key={p.preview} className="relative size-16 overflow-hidden rounded-xl bg-surface-2">
              {/* Local preview of the user's own photo (blob: URL). */}
              <span
                className="absolute inset-0 bg-cover bg-center"
                style={{ backgroundImage: `url(${p.preview})` }}
              />
              {!p.url && <span className="skeleton absolute inset-0 opacity-60" />}
              <button
                type="button"
                aria-label="Remove photo"
                onClick={() => setPhotos((all) => all.filter((_, n) => n !== i))}
                className="glass absolute right-1 top-1 flex size-6 items-center justify-center rounded-full"
              >
                <X size={12} aria-hidden />
              </button>
            </span>
          ))}
        </div>
      )}
      <div className="flex items-end gap-2">
        <Popover
          label="Attach"
          side="top"
          align="start"
          trigger={({ toggle, open: _open, ...aria }) => (
            <IconButton label="Attach" variant="tonal" onClick={toggle} {...aria}>
              <Paperclip size={19} aria-hidden />
            </IconButton>
          )}
        >
          {(close) => (
            <>
              <MenuItem
                icon={<ImagePlus />}
                onClick={() => {
                  close();
                  file.current?.click();
                }}
              >
                Photos (up to 4)
              </MenuItem>
              <MenuItem
                icon={<Tag />}
                onClick={() => {
                  close();
                  setShareItem(true);
                }}
              >
                Share an item
              </MenuItem>
            </>
          )}
        </Popover>
        <input
          ref={file}
          type="file"
          accept="image/*"
          multiple
          className="hidden"
          onChange={(e) => {
            void addPhotos(e.target.files);
            e.target.value = '';
          }}
        />
        <textarea
          ref={area}
          rows={1}
          value={text}
          maxLength={1000}
          onChange={(e) => {
            setText(e.target.value);
            autosize();
            ping();
          }}
          onKeyDown={onKey}
          placeholder="Message"
          aria-label="Message"
          className="max-h-40 min-h-11 flex-1 resize-none rounded-3xl border border-border-strong/50 bg-surface px-4 py-2.5 text-body-l outline-none focus:border-secondary"
        />
        <button
          type="button"
          onClick={submit}
          disabled={!canSend}
          aria-label="Send"
          className={clsx(
            'press flex size-11 shrink-0 items-center justify-center rounded-full transition-[background-color,transform,opacity] duration-200',
            canSend ? 'scale-100 bg-accent text-accent-ink' : 'scale-90 bg-surface-2 text-muted opacity-70',
          )}
        >
          {uploading ? (
            <RotateCw size={18} className="animate-spin" aria-hidden />
          ) : (
            <SendHorizontal size={19} aria-hidden />
          )}
        </button>
      </div>
      <ShareItemSheet
        open={shareItem}
        onClose={() => setShareItem(false)}
        onPick={(l, note) => {
          onSend(`${note ? `${note}\n` : ''}${window.location.origin}/@${l.seller.handle}/${l.slug}`);
          setShareItem(false);
        }}
      />
    </div>
  );
}

function ShareItemSheet({
  open,
  onClose,
  onPick,
}: {
  open: boolean;
  onClose(): void;
  onPick(l: ListingCard, note: string): void;
}) {
  const [tab, setTab] = useState<'mine' | 'saved'>('mine');
  const [q, setQ] = useState('');
  const [note, setNote] = useState('');
  const me = useMe();
  const mine = useQuery({
    queryKey: ['listings', 'mine'],
    queryFn: () => api<ListingCard[]>('/listings/mine'),
    enabled: open && Boolean(me.data?.seller),
  });
  const saved = useQuery({
    queryKey: ['saved'],
    queryFn: () => api<ListingCard[]>('/listings/saved'),
    enabled: open,
  });
  const list = ((tab === 'mine' ? mine.data : saved.data) ?? []).filter(
    (l) => l.status === 'active' && l.title.toLowerCase().includes(q.trim().toLowerCase()),
  );
  return (
    <Sheet open={open} onClose={onClose} title="Share an item">
      <div className="space-y-3">
        <div className="flex gap-2">
          {me.data?.seller && (
            <Chip selected={tab === 'mine'} onClick={() => setTab('mine')}>
              Your listings
            </Chip>
          )}
          <Chip selected={tab === 'saved' || !me.data?.seller} onClick={() => setTab('saved')}>
            Saved
          </Chip>
        </div>
        <Field label="Search" value={q} onChange={(e) => setQ(e.target.value)} />
        <Field
          label="Add a note (optional)"
          value={note}
          maxLength={200}
          onChange={(e) => setNote(e.target.value)}
        />
        <ul className="space-y-1">
          {list.slice(0, 30).map((l) => (
            <li key={l.id}>
              <button
                type="button"
                onClick={() => onPick(l, note.trim())}
                className="press flex w-full items-center gap-3 rounded-xl p-2 text-left hover:bg-surface-2"
              >
                <span className="relative size-12 shrink-0 overflow-hidden rounded-md bg-surface-2">
                  <Img src={l.cover ?? l.media?.poster} alt="" fill sizes="48px" className="object-cover" />
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-title-s">{l.title}</span>
                  <Price listing={l} size="sm" />
                </span>
                <SendHorizontal size={17} className="text-muted" aria-hidden />
              </button>
            </li>
          ))}
          {!list.length && (
            <li className="py-6 text-center text-body-m text-muted">Nothing to share here yet.</li>
          )}
        </ul>
      </div>
    </Sheet>
  );
}

/** Desktop ≥1280: the item this chat is about, with Buy / Make offer and the shop. */
export function ItemContext({ id }: { id: string }) {
  const inbox = useInbox(false);
  const convo = inbox.data?.find((c) => c.id === id);
  const listing = useQuery({
    queryKey: ['listing', convo?.listing.id],
    queryFn: () => api<ListingCard>(`/listings/${convo!.listing.id}`),
    enabled: Boolean(convo),
    staleTime: 60_000,
  });
  if (!convo) return null;
  const l = listing.data;
  return (
    <aside
      aria-label="Item"
      className="hidden w-[340px] shrink-0 overflow-y-auto border-l border-border p-4 xl:block"
    >
      <div className="space-y-4 animate-fade-in">
        <div className="relative aspect-[4/5] overflow-hidden rounded-card bg-surface-2">
          <Img src={l?.cover ?? convo.listing.poster} alt="" fill sizes="340px" className="object-cover" />
        </div>
        <div className="space-y-1">
          <p className="text-title-l">{convo.listing.title}</p>
          {l ? (
            <Price listing={l} size="md" />
          ) : (
            <p className="text-title-m tabular-nums">{formatNpr(convo.listing.pricePaisa)}</p>
          )}
          {convo.listing.status !== 'active' && (
            <p className="text-body-s text-progress">
              {convo.listing.status === 'sold' ? 'Sold' : 'Reserved'}
            </p>
          )}
        </div>
        <div className="flex flex-col gap-2">
          {convo.role === 'buyer' && convo.listing.status === 'active' && (
            <ButtonLink href={`/checkout/${convo.listing.id}`} size="lg">
              Buy{l ? ` · ${formatNpr(l.totalFromPaisa)}` : ''}
            </ButtonLink>
          )}
          <ButtonLink
            href={l ? `/@${l.seller.handle}/${l.slug}` : `/listings/${convo.listing.id}`}
            variant="tonal"
          >
            View item
          </ButtonLink>
          {l && (
            <ButtonLink href={`/@${l.seller.handle}`} variant="ghost">
              Visit @{l.seller.handle}
            </ButtonLink>
          )}
        </div>
        <p className="flex items-start gap-2 rounded-2xl bg-protected/10 p-3 text-body-s text-protected">
          <ShieldCheck size={16} className="mt-0.5 shrink-0" aria-hidden />
          Buy through Pikzu: your money is held until you confirm the item.
        </p>
      </div>
    </aside>
  );
}
