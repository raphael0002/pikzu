'use client';

import { useMutation, useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PasswordInput } from '@/components/auth-fields';
import { Alert, Button, Card, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

/** Change password, sign out other devices, delete account (30-day grace). */
export function AccountSecurity({ hasPassword }: { hasPassword: boolean }) {
  const router = useRouter();
  const [open, setOpen] = useState<'password' | 'delete' | null>(null);
  const [notice, setNotice] = useState<string>();
  const change = useMutation({
    meta: { inlineError: true },
    mutationFn: (body: { currentPassword: string; newPassword: string }) =>
      api('/auth/change-password', { method: 'POST', json: { ...body, revokeOtherSessions: true } }),
    onSuccess: () => {
      setOpen(null);
      setNotice('Password changed. Your other devices were signed out.');
    },
  });
  const others = useMutation({
    meta: { inlineError: true },
    mutationFn: () => api('/auth/revoke-other-sessions', { method: 'POST', json: {} }),
    onSuccess: () => setNotice('Signed out of your other devices.'),
  });
  const del = useMutation({
    meta: { inlineError: true },
    mutationFn: (body: { password?: string; confirm: string }) =>
      api('/me/delete', { method: 'POST', json: body }),
    onSuccess: () => {
      router.replace('/');
      router.refresh();
    },
  });
  const onChange = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    change.mutate({ currentPassword: String(f.get('current')), newPassword: String(f.get('next')) });
  };
  const onDelete = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    del.mutate({
      ...(hasPassword ? { password: String(f.get('password')) } : {}),
      confirm: String(f.get('confirm')),
    });
  };
  return (
    <Card className="space-y-3">
      <h2 className="text-title-l">Account & security</h2>
      {notice && <Alert tone="success">{notice}</Alert>}
      <div className="flex flex-wrap gap-2">
        {hasPassword && (
          <Button variant="secondary" onClick={() => setOpen(open === 'password' ? null : 'password')}>
            Change password
          </Button>
        )}
        <Button variant="secondary" disabled={others.isPending} onClick={() => others.mutate()}>
          Sign out other devices
        </Button>
        <Button variant="danger" onClick={() => setOpen(open === 'delete' ? null : 'delete')}>
          Delete account
        </Button>
      </div>
      {open === 'password' && (
        <form onSubmit={onChange} className="space-y-3 border-t border-border pt-3">
          <PasswordInput label="Current password" name="current" autoComplete="current-password" required />
          <PasswordInput
            label="New password"
            name="next"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
            hint="At least 10 characters."
          />
          {change.isError && <Alert tone="error">{errorMessage(change.error)}</Alert>}
          <Button type="submit" disabled={change.isPending}>
            Save
          </Button>
        </form>
      )}
      {open === 'delete' && (
        <form onSubmit={onDelete} className="space-y-3 border-t border-border pt-3 text-body-m">
          <p>You will be signed out everywhere and your shop’s items are hidden right away.</p>
          <p>You have 30 days to change your mind: sign in and choose Reactivate.</p>
          <p className="text-muted">
            After 30 days your profile, shop, photos and chats are removed for good. Order and payment records
            are kept as the law requires, under “Deleted user”. Orders still in progress need to finish first.
          </p>
          {hasPassword && (
            <PasswordInput label="Your password" name="password" autoComplete="current-password" required />
          )}
          <Field
            label="Type DELETE to confirm"
            name="confirm"
            required
            pattern="[Dd][Ee][Ll][Ee][Tt][Ee]"
            autoComplete="off"
          />
          {del.isError && <Alert tone="error">{errorMessage(del.error)}</Alert>}
          <Button type="submit" variant="danger" disabled={del.isPending}>
            Delete my account
          </Button>
        </form>
      )}
    </Card>
  );
}

/** Shown instead of the account page while a deletion is pending. */
export function ReactivateBanner({ scheduledFor }: { scheduledFor: string }) {
  const client = useQueryClient();
  const reactivate = useMutation({
    meta: { inlineError: true },
    mutationFn: () => api('/me/reactivate', { method: 'POST', json: {} }),
    onSuccess: () => void client.invalidateQueries(),
  });
  return (
    <Card className="space-y-3">
      <h2 className="text-title-l">Welcome back</h2>
      <p className="text-body-m">
        Your account is scheduled to be deleted on{' '}
        {new Date(scheduledFor).toLocaleDateString('en-GB', {
          day: 'numeric',
          month: 'long',
          year: 'numeric',
        })}
        . Reactivate it to keep your profile, shop, items and chats.
      </p>
      {reactivate.isError && <Alert tone="error">{errorMessage(reactivate.error)}</Alert>}
      <Button disabled={reactivate.isPending} onClick={() => reactivate.mutate()}>
        Reactivate my account
      </Button>
    </Card>
  );
}
