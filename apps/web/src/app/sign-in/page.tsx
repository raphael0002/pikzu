'use client';

import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState, type FormEvent } from 'react';
import posthog from 'posthog-js';
import { PasswordInput, VerifyEmailStep } from '@/components/auth-fields';
import { Alert, Button, Field, Page } from '@/components/ui';
import { authClient } from '@/lib/auth-client';

function SignInForm() {
  const router = useRouter();
  const next = useSearchParams().get('next') ?? '/';
  // Only same-site relative paths: no open redirects.
  const safeNext = next.startsWith('/') && !next.startsWith('//') ? next : '/';
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  // Signed in with an unverified email: the API just emailed a code.
  const [verifying, setVerifying] = useState<string>();

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError(undefined);
    const email = String(form.get('email')).trim();
    const { error: failure } = await authClient.signIn.email({
      email,
      password: String(form.get('password')),
    });
    setBusy(false);
    if (failure) {
      if (failure.status === 403) {
        setVerifying(email);
        return;
      }
      setError(
        failure.status === 429
          ? 'Too many attempts. Wait a minute and try again.'
          : 'Email or password is incorrect.',
      );
      return;
    }
    posthog.capture('sign_in_completed', { method: 'email_password' });
    router.replace(safeNext);
    router.refresh();
  };

  if (verifying) {
    return (
      <Page title="Verify your email">
        <VerifyEmailStep
          email={verifying}
          onVerified={() => {
            router.replace(safeNext);
            router.refresh();
          }}
        />
      </Page>
    );
  }

  return (
    <Page title="Sign in">
      {error && <Alert tone="error">{error}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <PasswordInput
          label="Password"
          name="password"
          autoComplete="current-password"
          required
          maxLength={128}
        />
        <Link href="/forgot-password" className="block text-sm text-muted underline">
          Forgot password?
        </Link>
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Signing in…' : 'Sign in'}
        </Button>
      </form>
      <Button
        variant="secondary"
        className="w-full"
        onClick={() => authClient.signIn.social({ provider: 'google', callbackURL: safeNext })}
      >
        Continue with Google
      </Button>
      <p className="text-sm text-muted">
        New to Pikzu?{' '}
        <Link href={`/sign-up?next=${encodeURIComponent(safeNext)}`} className="text-text underline">
          Create an account
        </Link>
      </p>
    </Page>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInForm />
    </Suspense>
  );
}
