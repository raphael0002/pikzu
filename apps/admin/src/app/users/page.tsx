'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { useState } from 'react';
import { Alert, Button, Card, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';
import { useOverview } from '@/lib/hooks';

interface UserRow {
  id: string;
  email: string;
  name: string;
  roles: string[];
  banned: boolean;
  seller: { handle: string } | null;
}

const ROLES = ['user', 'moderator', 'support', 'finance', 'admin'];

export default function UsersPage() {
  const client = useQueryClient();
  const isAdmin = useOverview().data?.roles.includes('admin') ?? false;
  const [q, setQ] = useState('');
  const users = useQuery({
    queryKey: ['users', q],
    enabled: q.trim().length >= 2,
    queryFn: () => api<UserRow[]>(`/admin/users?q=${encodeURIComponent(q.trim())}`),
  });
  const save = useMutation({
    mutationFn: ({ id, roles }: { id: string; roles: string[] }) =>
      api(`/admin/users/${id}/roles`, { method: 'POST', json: { roles } }),
    onSuccess: () => client.invalidateQueries({ queryKey: ['users'] }),
  });

  return (
    <div className="max-w-3xl space-y-4">
      <h1 className="text-2xl font-bold">Users & roles</h1>
      <Field label="Search by email or name" value={q} onChange={(e) => setQ(e.target.value)} />
      {save.isError && <Alert tone="error">{errorMessage(save.error)}</Alert>}
      {users.data?.map((u) => (
        <Card key={u.id} className="space-y-2">
          <p className="font-semibold">
            {u.name} · {u.email} {u.seller ? `· @${u.seller.handle}` : ''} {u.banned ? '· BANNED' : ''}
          </p>
          <div className="flex flex-wrap gap-2">
            {ROLES.map((role) => {
              const on = u.roles.includes(role);
              return (
                <Button
                  key={role}
                  variant={on ? 'primary' : 'secondary'}
                  disabled={!isAdmin || save.isPending}
                  onClick={() => {
                    const next = on
                      ? u.roles.filter((r) => r !== role)
                      : [...u.roles.filter((r) => r !== 'user'), role];
                    save.mutate({ id: u.id, roles: next.length ? next : ['user'] });
                  }}
                >
                  {role}
                </Button>
              );
            })}
          </div>
        </Card>
      ))}
      {!isAdmin && <p className="text-sm text-muted">Only admins can change roles.</p>}
    </div>
  );
}
