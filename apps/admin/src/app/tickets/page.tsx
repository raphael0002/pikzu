'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { useSearchParams } from 'next/navigation';
import { Suspense, useDeferredValue, useEffect, useState } from 'react';
import { Alert, Button, Card } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

type View = 'mine' | 'unassigned' | 'waiting' | 'all' | 'done';
type Status = 'open' | 'waiting_on_user' | 'resolved' | 'closed';
type Priority = 'normal' | 'high' | 'urgent';
interface Person {
  id: string;
  name: string;
  email: string;
}
interface TicketRow {
  id: string;
  number: number;
  subject: string;
  category: string;
  status: Status;
  priority: Priority;
  dueAt: string;
  createdAt: string;
  lastMessageAt: string;
  lastFrom: 'user' | 'staff';
  customer: Person | null;
  assignee: Person | null;
  overdue: boolean;
}
interface TicketDetail extends Omit<TicketRow, 'overdue'> {
  orderId: string | null;
  firstResponseAt: string | null;
  recentOrders: { id: string; number: string; state: string; totalPaisa: number; createdAt: string }[];
  messages: {
    id: string;
    fromStaff: boolean;
    internal: boolean;
    body: string;
    attachments: string[];
    author: Person | null;
    createdAt: string;
  }[];
}
interface Stats {
  open: number;
  mine: number;
  unassigned: number;
  overdue: number;
  waiting: number;
}

const VIEWS: { key: View; label: string; stat?: keyof Stats }[] = [
  { key: 'waiting', label: 'Needs reply', stat: 'waiting' },
  { key: 'mine', label: 'Mine', stat: 'mine' },
  { key: 'unassigned', label: 'Unassigned', stat: 'unassigned' },
  { key: 'all', label: 'All open', stat: 'open' },
  { key: 'done', label: 'Resolved' },
];
const STATUS_LABEL: Record<Status, string> = {
  open: 'Open',
  waiting_on_user: 'Waiting on customer',
  resolved: 'Resolved',
  closed: 'Closed',
};
const PRIORITY_TONE: Record<Priority, string> = {
  normal: 'bg-surface text-muted',
  high: 'bg-amber-500/15 text-amber-300',
  urgent: 'bg-red-500/15 text-red-300',
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Help desk: the queue on the left, the conversation and its controls on the right. */
function TicketsInner() {
  const params = useSearchParams();
  const [view, setView] = useState<View>('waiting');
  const [q, setQ] = useState('');
  const query = useDeferredValue(q.trim());
  const [selected, setSelected] = useState<string | null>(params.get('id'));
  const client = useQueryClient();

  const stats = useQuery({
    queryKey: ['support-stats'],
    queryFn: () => api<Stats>('/admin/support/stats'),
    refetchInterval: 30_000,
  });
  const list = useQuery({
    queryKey: ['support-tickets', view, query],
    queryFn: () =>
      api<TicketRow[]>(
        `/admin/support/tickets?${new URLSearchParams({ view, ...(query ? { q: query } : {}) })}`,
      ),
    refetchInterval: 30_000,
  });
  useEffect(() => {
    if (!selected && list.data?.[0]) setSelected(list.data[0].id);
  }, [list.data, selected]);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">Help desk</h1>
          <p className="text-sm text-muted">
            {stats.data
              ? `${stats.data.open} open · ${stats.data.overdue} past the first-reply target`
              : 'Loading…'}
          </p>
        </div>
        <input
          value={q}
          onChange={(e) => setQ(e.target.value)}
          placeholder="Search #number or subject"
          className="h-10 w-64 rounded-card border border-border bg-surface px-3 text-sm outline-none focus:border-accent"
          aria-label="Search tickets"
        />
      </div>

      <nav className="flex flex-wrap gap-2" aria-label="Queues">
        {VIEWS.map((v) => (
          <button
            key={v.key}
            type="button"
            onClick={() => {
              setView(v.key);
              setSelected(null);
            }}
            className={clsx(
              'h-9 rounded-full px-4 text-sm',
              view === v.key ? 'bg-text text-bg' : 'bg-surface text-muted hover:text-text',
            )}
          >
            {v.label}
            {v.stat && stats.data ? ` · ${stats.data[v.stat]}` : ''}
          </button>
        ))}
      </nav>

      <div className="grid gap-4 lg:grid-cols-[minmax(280px,380px)_1fr]">
        <ul className="max-h-[70vh] space-y-2 overflow-y-auto pr-1">
          {list.isError && <Alert tone="error">{errorMessage(list.error)}</Alert>}
          {list.data?.length === 0 && <p className="p-4 text-sm text-muted">Nothing here.</p>}
          {list.data?.map((t) => (
            <li key={t.id}>
              <button
                type="button"
                onClick={() => setSelected(t.id)}
                className={clsx(
                  'w-full rounded-card border p-3 text-left transition',
                  selected === t.id ? 'border-accent bg-surface' : 'border-border hover:bg-surface',
                )}
              >
                <div className="flex items-center gap-2 text-xs">
                  <span className="font-mono text-muted">#{t.number}</span>
                  <span className={clsx('rounded-full px-2 py-0.5 capitalize', PRIORITY_TONE[t.priority])}>
                    {t.priority}
                  </span>
                  {t.overdue && (
                    <span className="rounded-full bg-red-500/15 px-2 py-0.5 text-red-300">Overdue</span>
                  )}
                  {t.lastFrom === 'user' && t.status === 'open' && (
                    <span className="ml-auto size-2 rounded-full bg-accent" aria-label="Needs reply" />
                  )}
                </div>
                <p className="mt-1 line-clamp-1 font-medium">{t.subject}</p>
                <p className="mt-0.5 line-clamp-1 text-xs text-muted">
                  {t.customer?.email ?? 'Unknown'} · {t.category} · {when(t.lastMessageAt)}
                </p>
                <p className="mt-0.5 text-xs text-muted">
                  {t.assignee ? `→ ${t.assignee.name}` : 'Unassigned'}
                </p>
              </button>
            </li>
          ))}
        </ul>
        {selected ? (
          <TicketPanel
            id={selected}
            onChanged={() => {
              void client.invalidateQueries({ queryKey: ['support-tickets'] });
              void client.invalidateQueries({ queryKey: ['support-stats'] });
            }}
          />
        ) : (
          <Card>
            <p className="text-muted">Pick a ticket.</p>
          </Card>
        )}
      </div>
    </div>
  );
}

function TicketPanel({ id, onChanged }: { id: string; onChanged: () => void }) {
  const client = useQueryClient();
  const [body, setBody] = useState('');
  const [internal, setInternal] = useState(false);
  const ticket = useQuery({
    queryKey: ['support-ticket', id],
    queryFn: () => api<TicketDetail>(`/admin/support/tickets/${id}`),
    refetchInterval: 20_000,
  });
  const agents = useQuery({
    queryKey: ['support-agents'],
    queryFn: () => api<Person[]>('/admin/support/agents'),
    staleTime: 300_000,
  });
  const done = (data: TicketDetail) => {
    client.setQueryData(['support-ticket', id], data);
    onChanged();
  };
  const reply = useMutation({
    mutationFn: (status?: 'resolved') =>
      api<TicketDetail>(`/admin/support/tickets/${id}/messages`, {
        method: 'POST',
        json: { body, internal, ...(status && !internal ? { status } : {}) },
      }),
    onSuccess: (data) => {
      setBody('');
      done(data);
    },
  });
  const update = useMutation({
    mutationFn: (patch: { status?: Status; priority?: Priority; assigneeUserId?: string | null }) =>
      api<TicketDetail>(`/admin/support/tickets/${id}`, { method: 'PATCH', json: patch }),
    onSuccess: done,
  });
  const t = ticket.data;
  if (ticket.isError) return <Alert tone="error">{errorMessage(ticket.error)}</Alert>;
  if (!t) return <Card>Loading…</Card>;

  return (
    <Card className="flex max-h-[78vh] flex-col gap-4">
      <header className="space-y-2 border-b border-border pb-3">
        <p className="text-xs text-muted">
          #{t.number} · {t.category} · opened {when(t.createdAt)} · first reply due {when(t.dueAt)}
          {t.firstResponseAt ? ` · answered ${when(t.firstResponseAt)}` : ''}
        </p>
        <h2 className="text-lg font-semibold">{t.subject}</h2>
        <p className="text-sm text-muted">
          {t.customer?.name} · {t.customer?.email}
        </p>
        <div className="flex flex-wrap gap-2 text-sm">
          <select
            value={t.status}
            onChange={(e) => update.mutate({ status: e.target.value as Status })}
            className="h-9 rounded-card border border-border bg-bg px-2"
            aria-label="Status"
          >
            {Object.entries(STATUS_LABEL).map(([k, v]) => (
              <option key={k} value={k}>
                {v}
              </option>
            ))}
          </select>
          <select
            value={t.priority}
            onChange={(e) => update.mutate({ priority: e.target.value as Priority })}
            className="h-9 rounded-card border border-border bg-bg px-2 capitalize"
            aria-label="Priority"
          >
            {(['normal', 'high', 'urgent'] as const).map((p) => (
              <option key={p} value={p}>
                {p}
              </option>
            ))}
          </select>
          <select
            value={t.assignee?.id ?? ''}
            onChange={(e) => update.mutate({ assigneeUserId: e.target.value || null })}
            className="h-9 rounded-card border border-border bg-bg px-2"
            aria-label="Assignee"
          >
            <option value="">Unassigned</option>
            {agents.data?.map((a) => (
              <option key={a.id} value={a.id}>
                {a.name}
              </option>
            ))}
          </select>
        </div>
        {!!t.recentOrders.length && (
          <details className="text-xs text-muted">
            <summary className="cursor-pointer">Recent orders ({t.recentOrders.length})</summary>
            <ul className="mt-1 space-y-0.5">
              {t.recentOrders.map((o) => (
                <li key={o.id} className={o.id === t.orderId ? 'text-text' : ''}>
                  {o.number} · {o.state} · {formatNpr(o.totalPaisa)} · {when(o.createdAt)}
                </li>
              ))}
            </ul>
          </details>
        )}
      </header>

      <ol className="flex-1 space-y-3 overflow-y-auto pr-1">
        {t.messages.map((m) => (
          <li
            key={m.id}
            className={clsx(
              'max-w-[85%] rounded-2xl px-4 py-3 text-sm',
              m.internal
                ? 'ml-auto border border-dashed border-amber-400/50 bg-amber-500/10'
                : m.fromStaff
                  ? 'ml-auto bg-[#5B4BD6] text-white'
                  : 'bg-bg',
            )}
          >
            <p className="mb-1 text-xs opacity-70">
              {m.internal ? 'Internal note · ' : ''}
              {m.author?.name ?? 'Unknown'} · {when(m.createdAt)}
            </p>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {m.attachments.map((url) => (
              <a
                key={url}
                href={url}
                target="_blank"
                rel="noreferrer noopener"
                className="mt-2 block underline"
              >
                Attachment
              </a>
            ))}
          </li>
        ))}
      </ol>

      <form
        className="space-y-2 border-t border-border pt-3"
        onSubmit={(e) => {
          e.preventDefault();
          if (body.trim().length >= 2) reply.mutate(undefined);
        }}
      >
        {(reply.isError || update.isError) && (
          <Alert tone="error">{errorMessage(reply.error ?? update.error)}</Alert>
        )}
        <textarea
          value={body}
          onChange={(e) => setBody(e.target.value.slice(0, 4000))}
          rows={4}
          placeholder={
            internal ? 'Private note for staff (the customer never sees it)' : 'Reply to the customer'
          }
          className={clsx(
            'w-full rounded-card border bg-bg p-3 text-sm outline-none focus:border-accent',
            internal ? 'border-amber-400/50' : 'border-border',
          )}
        />
        <div className="flex flex-wrap items-center gap-2">
          <label className="mr-auto flex items-center gap-2 text-sm text-muted">
            <input type="checkbox" checked={internal} onChange={(e) => setInternal(e.target.checked)} />
            Internal note
          </label>
          <Button type="submit" disabled={reply.isPending || body.trim().length < 2}>
            {internal ? 'Add note' : 'Send reply'}
          </Button>
          {!internal && (
            <Button
              type="button"
              variant="secondary"
              disabled={reply.isPending || body.trim().length < 2}
              onClick={() => reply.mutate('resolved')}
            >
              Send & resolve
            </Button>
          )}
        </div>
      </form>
    </Card>
  );
}

export default function TicketsPage() {
  return (
    <Suspense>
      <TicketsInner />
    </Suspense>
  );
}
