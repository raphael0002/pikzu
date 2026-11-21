'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import type { ColumnDef } from '@tanstack/react-table';
import clsx from 'clsx';
import Link from 'next/link';
import { useMemo, useState } from 'react';
import {
  DataTable,
  FilterBar,
  SearchInput,
  TabBar,
  TableCard,
  toQuery,
  useTableParams,
} from '@/components/data-table';
import { Sheet } from '@/components/overlay';
import { toast } from '@/components/toast';
import {
  Alert,
  Badge,
  Button,
  Field,
  PageHeader,
  SectionTitle,
  Select,
  Skeleton,
  Switch,
  Textarea,
  type Tone,
} from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { ago, formatNpr, humanize, when } from '@/lib/format';
import type { Paged } from '@/lib/hooks';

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

const VIEWS: { value: View; label: string; stat?: keyof Stats }[] = [
  { value: 'waiting', label: 'Needs reply', stat: 'waiting' },
  { value: 'mine', label: 'Mine', stat: 'mine' },
  { value: 'unassigned', label: 'Unassigned', stat: 'unassigned' },
  { value: 'all', label: 'All open', stat: 'open' },
  { value: 'done', label: 'Resolved' },
];
const STATUS_LABEL: Record<Status, string> = {
  open: 'Open',
  waiting_on_user: 'Waiting on customer',
  resolved: 'Resolved',
  closed: 'Closed',
};
const STATUS_TONE: Record<Status, Tone> = {
  open: 'warning',
  waiting_on_user: 'info',
  resolved: 'success',
  closed: 'neutral',
};
const PRIORITY_TONE: Record<Priority, Tone> = { normal: 'neutral', high: 'warning', urgent: 'danger' };
const LISTS = ['support-tickets', 'support-stats'];

/** Help desk: queues by view, a ticket opens in a sheet with the thread and its controls. */
export default function TicketsPage() {
  // `id` is the old deep link (notification emails link to /tickets?id=…); `open` is the sheet.
  const { params, set, reset } = useTableParams({ view: 'waiting', open: '', id: '' });
  const qs = toQuery(params, ['view']);

  const stats = useQuery({
    queryKey: ['support-stats'],
    queryFn: () => api<Stats>('/admin/support/stats'),
    refetchInterval: 30_000,
  });
  const list = useQuery({
    queryKey: ['support-tickets', qs],
    queryFn: () => api<Paged<TicketRow>>(`/admin/support/tickets?${qs}`),
    refetchInterval: 30_000,
  });

  const columns = useMemo<ColumnDef<TicketRow>[]>(
    () => [
      {
        id: 'subject',
        header: 'Ticket',
        meta: { className: 'max-w-[360px]' },
        cell: ({ row: { original: t } }) => (
          <div className="flex min-w-0 items-start gap-2">
            <span
              className={clsx(
                'mt-1.5 size-2 shrink-0 rounded-full',
                t.lastFrom === 'user' && t.status === 'open' ? 'bg-primary' : 'bg-transparent',
              )}
              aria-label={t.lastFrom === 'user' && t.status === 'open' ? 'Needs reply' : undefined}
            />
            <div className="min-w-0">
              <span className="block truncate font-medium">{t.subject}</span>
              <span className="block truncate text-xs text-muted-foreground">
                <span className="font-mono">#{t.number}</span> · {humanize(t.category)}
              </span>
            </div>
          </div>
        ),
      },
      {
        id: 'customer',
        header: 'Customer',
        meta: { className: 'hidden md:table-cell max-w-[220px]' },
        cell: ({ row: { original: t } }) => (
          <span className="block truncate text-muted-foreground">{t.customer?.email ?? 'Unknown'}</span>
        ),
      },
      {
        id: 'priority',
        header: 'Priority',
        cell: ({ row: { original: t } }) => (
          <span className="inline-flex flex-wrap gap-1">
            <Badge tone={PRIORITY_TONE[t.priority]}>{humanize(t.priority)}</Badge>
            {t.overdue && (
              <Badge tone="danger" dot>
                Overdue
              </Badge>
            )}
          </span>
        ),
      },
      {
        id: 'status',
        header: 'Status',
        meta: { className: 'hidden sm:table-cell' },
        cell: ({ row: { original: t } }) => (
          <Badge tone={STATUS_TONE[t.status]} dot>
            {STATUS_LABEL[t.status]}
          </Badge>
        ),
      },
      {
        id: 'assignee',
        header: 'Assignee',
        meta: { className: 'hidden lg:table-cell' },
        cell: ({ row: { original: t } }) => (
          <span className={t.assignee ? undefined : 'text-muted-foreground'}>
            {t.assignee?.name ?? 'Unassigned'}
          </span>
        ),
      },
      {
        id: 'lastMessageAt',
        header: 'Last message',
        cell: ({ row: { original: t } }) => (
          <span className="whitespace-nowrap text-muted-foreground" title={when(t.lastMessageAt)}>
            {ago(t.lastMessageAt)}
          </span>
        ),
      },
    ],
    [],
  );

  const openId = String(params.open || params.id) || null;
  const s = stats.data;

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Help desk"
        description={
          s ? (
            <>
              <span className="tabular-nums">{s.open}</span> open ·{' '}
              <span className={clsx('tabular-nums', s.overdue > 0 && 'text-danger')}>{s.overdue}</span> past
              the first-reply target
            </>
          ) : (
            'Customer tickets by queue.'
          )
        }
      />

      <TabBar
        value={String(params.view)}
        onChange={(v) => set({ view: v })}
        tabs={VIEWS.map((v) => ({
          value: v.value,
          label: v.label,
          count: v.stat && s ? s[v.stat] : undefined,
        }))}
      />
      <FilterBar active={Boolean(params.q)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="#number or subject…" />
      </FilterBar>
      <TableCard>
        <DataTable
          columns={columns}
          data={list.data?.items}
          total={list.data?.total}
          params={params}
          setParams={set}
          loading={list.isFetching}
          error={list.isError ? errorMessage(list.error) : undefined}
          getRowId={(t) => t.id}
          selectedId={openId}
          onRowClick={(t) => set({ open: t.id, id: '' })}
          empty={{ title: 'Nothing here', body: 'No tickets in this queue.' }}
        />
      </TableCard>

      <TicketSheet id={openId} onClose={() => set({ open: '', id: '' })} />
    </div>
  );
}

function TicketSheet({ id, onClose }: { id: string | null; onClose(): void }) {
  const client = useQueryClient();
  const [draft, setDraft] = useState({ id: '', body: '', internal: false });
  const body = draft.id === id ? draft.body : '';
  const internal = draft.id === id && draft.internal;
  const edit = (patch: Partial<{ body: string; internal: boolean }>) =>
    setDraft({ id: id ?? '', body, internal, ...patch });

  const ticket = useQuery({
    queryKey: ['support-ticket', id],
    queryFn: () => api<TicketDetail>(`/admin/support/tickets/${id}`),
    enabled: Boolean(id),
    refetchInterval: 20_000,
    placeholderData: undefined,
  });
  const agents = useQuery({
    queryKey: ['support-agents'],
    queryFn: () => api<Person[]>('/admin/support/agents'),
    staleTime: 300_000,
    enabled: Boolean(id),
  });
  const done = (data: TicketDetail) => {
    client.setQueryData(['support-ticket', id], data);
    for (const k of LISTS) void client.invalidateQueries({ queryKey: [k] });
    void client.invalidateQueries({ queryKey: ['overview'] });
  };
  const reply = useMutation({
    mutationFn: (status?: 'resolved') =>
      api<TicketDetail>(`/admin/support/tickets/${id}/messages`, {
        method: 'POST',
        json: { body: body.trim(), internal, ...(status && !internal ? { status } : {}) },
      }),
    onSuccess: (data, status) => {
      edit({ body: '' });
      done(data);
      toast({
        message: internal ? 'Note added' : status ? 'Reply sent, ticket resolved' : 'Reply sent',
        tone: 'success',
      });
    },
  });
  const update = useMutation({
    mutationFn: (patch: { status?: Status; priority?: Priority; assigneeUserId?: string | null }) =>
      api<TicketDetail>(`/admin/support/tickets/${id}`, { method: 'PATCH', json: patch }),
    meta: { success: 'Ticket updated' },
    onSuccess: done,
  });

  const t = ticket.data;
  const canSend = body.trim().length >= 2 && !reply.isPending;

  return (
    <Sheet
      open={Boolean(id)}
      onClose={onClose}
      size="lg"
      title={t ? t.subject : 'Ticket'}
      description={
        t ? (
          <>
            <span className="font-mono">#{t.number}</span> · {t.customer?.name ?? 'Unknown'} ·{' '}
            {t.customer?.email ?? '—'}
          </>
        ) : undefined
      }
      footer={
        t ? (
          <form
            className="w-full space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (canSend) reply.mutate(undefined);
            }}
          >
            <Textarea
              value={body}
              onChange={(e) => edit({ body: e.target.value.slice(0, 4000) })}
              rows={3}
              aria-label={internal ? 'Internal note' : 'Reply'}
              placeholder={
                internal ? 'Private note for staff (the customer never sees it)' : 'Reply to the customer'
              }
              className={internal ? '!border-progress/50' : undefined}
            />
            <div className="flex flex-wrap items-center gap-2">
              <div className="mr-auto flex items-center gap-2 text-sm text-muted-foreground">
                <Switch checked={internal} onChange={(v) => edit({ internal: v })} label="Internal note" />
                <span aria-hidden>Internal note</span>
              </div>
              {!internal && (
                <Button variant="secondary" disabled={!canSend} onClick={() => reply.mutate('resolved')}>
                  Send & resolve
                </Button>
              )}
              <Button type="submit" disabled={!canSend} loading={reply.isPending}>
                {internal ? 'Add note' : 'Send reply'}
              </Button>
            </div>
          </form>
        ) : undefined
      }
    >
      {ticket.isError && <Alert tone="error">{errorMessage(ticket.error)}</Alert>}
      {!t && !ticket.isError && (
        <div className="space-y-3">
          {Array.from({ length: 6 }, (_, i) => (
            <Skeleton key={i} className="h-10 w-full" />
          ))}
        </div>
      )}
      {t && (
        <div className="space-y-1">
          <div className="grid items-start gap-4 sm:grid-cols-3">
            <Field label="Status">
              <Select
                value={t.status}
                disabled={update.isPending}
                onChange={(e) => update.mutate({ status: e.target.value as Status })}
              >
                {Object.entries(STATUS_LABEL).map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Priority">
              <Select
                value={t.priority}
                disabled={update.isPending}
                onChange={(e) => update.mutate({ priority: e.target.value as Priority })}
              >
                {(['normal', 'high', 'urgent'] as const).map((p) => (
                  <option key={p} value={p}>
                    {humanize(p)}
                  </option>
                ))}
              </Select>
            </Field>
            <Field label="Assignee">
              <Select
                value={t.assignee?.id ?? ''}
                disabled={update.isPending}
                onChange={(e) => update.mutate({ assigneeUserId: e.target.value || null })}
              >
                <option value="">Unassigned</option>
                {agents.data?.map((a) => (
                  <option key={a.id} value={a.id}>
                    {a.name}
                  </option>
                ))}
              </Select>
            </Field>
          </div>

          <p className="pt-3 text-xs text-muted-foreground">
            {humanize(t.category)} · opened {when(t.createdAt)} · first reply due {when(t.dueAt)}
            {t.firstResponseAt ? ` · answered ${when(t.firstResponseAt)}` : ''}
          </p>

          {t.recentOrders.length > 0 && (
            <>
              <SectionTitle>Recent orders</SectionTitle>
              <ul className="divide-y divide-border rounded-control border border-border text-sm">
                {t.recentOrders.map((o) => (
                  <li key={o.id}>
                    <Link
                      href={`/orders?open=${o.id}`}
                      className={clsx(
                        'flex items-center justify-between gap-3 px-3 py-2 hover:bg-surface-2',
                        o.id === t.orderId ? 'text-text' : 'text-muted-foreground',
                      )}
                    >
                      <span className="min-w-0 truncate">
                        <span className="font-medium">{o.number}</span> · {humanize(o.state)} ·{' '}
                        {when(o.createdAt)}
                        {o.id === t.orderId && <span className="text-primary"> · this ticket</span>}
                      </span>
                      <span className="tabular-nums">{formatNpr(o.totalPaisa)}</span>
                    </Link>
                  </li>
                ))}
              </ul>
            </>
          )}

          <SectionTitle>Conversation</SectionTitle>
          <ol className="space-y-3">
            {t.messages.map((m) => (
              <li
                key={m.id}
                className={clsx(
                  'max-w-[85%] rounded-2xl px-4 py-3 text-sm',
                  m.internal
                    ? 'ml-auto border border-dashed border-progress/50 bg-progress/10'
                    : m.fromStaff
                      ? 'ml-auto bg-primary/15'
                      : 'bg-surface-2',
                )}
              >
                <p className="mb-1 text-xs text-muted-foreground">
                  {m.internal ? 'Internal note · ' : ''}
                  {m.author?.name ?? 'Unknown'} · {when(m.createdAt)}
                </p>
                <p className="whitespace-pre-wrap break-words">{m.body}</p>
                {m.attachments.map((url, i) => (
                  <a
                    key={url}
                    href={url}
                    target="_blank"
                    rel="noreferrer noopener"
                    className="mt-2 block text-primary underline"
                  >
                    Attachment {i + 1}
                  </a>
                ))}
              </li>
            ))}
          </ol>
        </div>
      )}
    </Sheet>
  );
}
