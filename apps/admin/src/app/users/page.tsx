'use client';

import type { ColumnDef } from '@tanstack/react-table';
import { useMemo, useState } from 'react';
import {
  DataTable,
  FilterBar,
  FilterSelect,
  SearchInput,
  TableCard,
  useTableParams,
} from '@/components/data-table';
import { Sheet, useConfirm } from '@/components/overlay';
import { Alert, Badge, Button, DetailList, PageHeader, SectionTitle, Switch } from '@/components/kit';
import { api, errorMessage } from '@/lib/api';
import { day, humanize, when } from '@/lib/format';
import { useAction, useOverview, usePaged } from '@/lib/hooks';

interface UserRow {
  id: string;
  email: string;
  name: string;
  roles: string[];
  banned: boolean;
  createdAt: string;
  seller: { handle: string } | null;
}

const ROLES = ['user', 'moderator', 'support', 'finance', 'admin'];
const ROLE_FILTERS = [
  { value: 'staff', label: 'Any staff role' },
  ...ROLES.map((r) => ({ value: r, label: r === 'user' ? 'Customers only' : humanize(r) })),
];
const FILTERS = ['role', 'banned'];

/** Everyone with an account: search, filter by role or ban, edit staff roles, ban or unban. */
export default function UsersPage() {
  const { params, set, reset } = useTableParams({ role: '', banned: '', open: '' });
  const list = usePaged<UserRow>('admin-users', '/admin/users', params, FILTERS);

  const columns = useMemo<ColumnDef<UserRow>[]>(
    () => [
      {
        id: 'name',
        header: 'Name',
        enableSorting: true,
        cell: ({ row: { original: u } }) => (
          <div className="min-w-0">
            <span className="block max-w-56 truncate font-semibold">{u.name}</span>
            {u.seller && <span className="block text-xs text-muted-foreground">@{u.seller.handle}</span>}
          </div>
        ),
      },
      {
        id: 'email',
        header: 'Email',
        enableSorting: true,
        cell: ({ row: { original: u } }) => (
          <span className="block max-w-64 truncate text-muted-foreground">{u.email}</span>
        ),
      },
      {
        id: 'roles',
        header: 'Roles',
        cell: ({ row: { original: u } }) => (
          <div className="flex flex-wrap gap-1">
            {u.roles.map((r) => (
              <Badge key={r} tone={r === 'admin' ? 'accent' : r === 'user' ? 'neutral' : 'violet'}>
                {humanize(r)}
              </Badge>
            ))}
            {u.banned && <Badge tone="danger">Banned</Badge>}
          </div>
        ),
      },
      {
        id: 'createdAt',
        header: 'Joined',
        enableSorting: true,
        meta: { className: 'hidden md:table-cell' },
        cell: ({ row: { original: u } }) => (
          <span className="whitespace-nowrap text-muted-foreground">{day(u.createdAt)}</span>
        ),
      },
    ],
    [],
  );

  const open = list.data?.items.find((u) => u.id === params.open);

  return (
    <div className="animate-fade-in space-y-5">
      <PageHeader
        title="Users & roles"
        description="Find any account, give staff roles, or ban an account."
      />

      <FilterBar active={Boolean(params.q || params.role || params.banned)} onReset={reset}>
        <SearchInput value={params.q} onChange={(q) => set({ q })} placeholder="Email or name" />
        <FilterSelect
          label="Roles"
          value={String(params.role)}
          onChange={(v) => set({ role: v })}
          options={ROLE_FILTERS}
        />
        <FilterSelect
          label="Accounts"
          value={String(params.banned)}
          onChange={(v) => set({ banned: v })}
          options={[
            { value: 'false', label: 'Not banned' },
            { value: 'true', label: 'Banned' },
          ]}
        />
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
          getRowId={(u) => u.id}
          selectedId={String(params.open) || null}
          onRowClick={(u) => set({ open: u.id })}
          empty={{ title: 'No accounts match', body: 'Try another search or filter.' }}
        />
      </TableCard>

      <Sheet
        open={Boolean(params.open)}
        onClose={() => set({ open: '' })}
        title={open ? open.name : 'Account'}
        description={open?.email}
      >
        {open ? (
          <UserDetail key={`${open.id}:${open.roles.join()}`} u={open} />
        ) : (
          !list.isFetching && (
            <Alert>This account isn&apos;t on the current page. Close and search for it.</Alert>
          )
        )}
      </Sheet>
    </div>
  );
}

function UserDetail({ u }: { u: UserRow }) {
  const confirm = useConfirm();
  const isAdmin = useOverview().data?.roles.includes('admin') ?? false;
  const [roles, setRoles] = useState(u.roles);
  const save = useAction<string[]>(['admin-users'], 'Roles saved', (next) =>
    api(`/admin/users/${u.id}/roles`, { method: 'POST', json: { roles: next } }),
  );
  const ban = useAction<{ banned: boolean; reason?: string }>(
    ['admin-users', 'admin-sellers'],
    'Account updated',
    (body) => api(`/admin/users/${u.id}/ban`, { method: 'POST', json: body }),
  );

  const toggle = (role: string, on: boolean) =>
    setRoles((cur) => {
      const next = on ? [...cur.filter((r) => r !== 'user'), role] : cur.filter((r) => r !== role);
      return next.length ? next : ['user'];
    });
  const changed = [...roles].sort().join() !== [...u.roles].sort().join();

  const saveRoles = async () => {
    const res = await confirm({
      title: `Change ${u.name}'s roles?`,
      body: `New roles: ${roles.map(humanize).join(', ')}. Staff roles open parts of this admin.`,
      confirmLabel: 'Save roles',
      danger: roles.includes('admin') && !u.roles.includes('admin'),
    });
    if (res) save.mutate(roles);
  };
  const setBan = async (banned: boolean) => {
    const res = await confirm(
      banned
        ? {
            title: `Ban ${u.name}?`,
            body: 'Signs them out everywhere and blocks their account.',
            confirmLabel: 'Ban account',
            danger: true,
            note: { label: 'Reason', required: true },
          }
        : { title: `Unban ${u.name}?`, body: 'They can sign in and use Pikzu again.', confirmLabel: 'Unban' },
    );
    if (res) ban.mutate(banned ? { banned, reason: res.note } : { banned });
  };

  return (
    <div className="space-y-1">
      <DetailList
        items={[
          ['Email', u.email],
          ['Shop', u.seller ? `@${u.seller.handle}` : 'None'],
          ['Joined', when(u.createdAt)],
          ['Status', u.banned ? <Badge tone="danger">Banned</Badge> : <Badge tone="success">Active</Badge>],
        ]}
      />

      <SectionTitle>Roles</SectionTitle>
      {!isAdmin && (
        <div className="mb-2">
          <Alert>Only admins can change roles.</Alert>
        </div>
      )}
      <div className="divide-y divide-border rounded-control border border-border">
        {ROLES.map((role) => (
          <div key={role} className="flex items-center justify-between gap-3 px-3 py-2.5 text-sm">
            <span>{humanize(role)}</span>
            <Switch
              label={humanize(role)}
              checked={roles.includes(role)}
              disabled={!isAdmin || save.isPending}
              onChange={(on) => toggle(role, on)}
            />
          </div>
        ))}
      </div>
      {isAdmin && (
        <div className="flex justify-end gap-2 pt-3">
          {changed && (
            <Button variant="ghost" onClick={() => setRoles(u.roles)}>
              Undo
            </Button>
          )}
          <Button loading={save.isPending} disabled={!changed} onClick={saveRoles}>
            Save roles
          </Button>
        </div>
      )}

      {isAdmin && (
        <>
          <SectionTitle>Account</SectionTitle>
          <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-border px-3 py-3">
            <p className="text-sm text-muted-foreground">
              {u.banned ? 'This account is banned.' : 'Banning signs them out everywhere.'}
            </p>
            {u.banned ? (
              <Button variant="secondary" loading={ban.isPending} onClick={() => setBan(false)}>
                Unban
              </Button>
            ) : (
              <Button variant="danger" loading={ban.isPending} onClick={() => setBan(true)}>
                Ban account
              </Button>
            )}
          </div>
        </>
      )}
    </div>
  );
}
