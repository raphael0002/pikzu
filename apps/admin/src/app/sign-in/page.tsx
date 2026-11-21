'use client';

import { useQueryClient } from '@tanstack/react-query';
import { Lock } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Field } from '@/components/kit';
import { api } from '@/lib/api';
import { authClient } from '@/lib/auth-client';

/** Staff sign-in. Accounts without a staff role are signed straight back out. */
export default function SignInPage() {
  const router = useRouter();
  const client = useQueryClient();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setError(undefined);
    setBusy(true);
    const form = new FormData(event.currentTarget);
    const { error: failure } = await authClient.signIn.email({
      email: String(form.get('email')),
      password: String(form.get('password')),
    });
    if (failure) {
      setBusy(false);
      setError(
        failure.status === 429
          ? 'Too many attempts. Wait a minute and try again.'
          : 'Wrong email or password.',
      );
      return;
    }
    const staff = await api('/admin/overview').then(
      () => true,
      () => false,
    );
    if (!staff) {
      await authClient.signOut().catch(() => undefined);
      setBusy(false);
      setError('This account has no staff access.');
      return;
    }
    // Drop the signed-out answers (401s) cached before sign-in; active queries refetch.
    await client.resetQueries();
    router.replace('/');
    router.refresh();
  };

  return (
    <main className="relative flex min-h-dvh items-center justify-center overflow-hidden px-4">
      <div
        aria-hidden
        className="pointer-events-none absolute -top-40 left-1/2 size-[640px] -translate-x-1/2 rounded-full opacity-20 blur-3xl"
        style={{ background: 'radial-gradient(circle, #FFC929, transparent 60%)' }}
      />
      <div className="relative w-full max-w-sm animate-rise-in">
        <div className="mb-6 flex flex-col items-center text-center">
          <img src="/icon.svg" alt="" className="mb-4 size-12 rounded-xl" />
          <h1 className="text-2xl font-bold tracking-tight">Pikzu Admin</h1>
          <p className="mt-1 text-sm text-muted-foreground">Staff only. Every action is recorded.</p>
        </div>
        <form
          onSubmit={submit}
          className="space-y-4 rounded-card border border-border bg-surface p-6 shadow-pop"
        >
          {error && <Alert tone="error">{error}</Alert>}
          <Field label="Email" name="email" type="email" autoComplete="username" required autoFocus />
          <Field label="Password" name="password" type="password" autoComplete="current-password" required />
          <Button type="submit" className="w-full" loading={busy} icon={Lock}>
            Sign in
          </Button>
        </form>
        <p className="mt-4 text-center text-xs text-muted-foreground">
          Sessions end after 30 minutes without activity.
        </p>
      </div>
    </main>
  );
}
