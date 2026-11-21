'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { PasswordInput, VerifyEmailStep } from '@/components/auth-fields';
import { GoogleButton, OrDivider } from '@/components/auth-shell';
import { Alert, Button, Field } from '@/components/ui';
import { authClient } from '@/lib/auth-client';

/** Only same-site relative paths: no open redirects. */
export function safeNextPath(next: string | null | undefined): string {
  return next && next.startsWith('/') && !next.startsWith('//') ? next : '/';
}

/**
 * Email + password (with the verify-email step) and Google. Used by the sign-in page and by
 * the sign-in popup that opens over the page when a signed-out visitor tries an action.
 */
export function SignInForm({
  next,
  onSignedIn,
  onVerifying,
}: {
  next: string;
  onSignedIn(): void;
  /** The form swapped to the "enter the code we emailed" step. */
  onVerifying?(email: string): void;
}) {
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
        onVerifying?.(email);
        return;
      }
      setError(
        failure.status === 429
          ? 'Too many attempts. Wait a minute and try again.'
          : 'Email or password is incorrect.',
      );
      return;
    }
    onSignedIn();
  };

  if (verifying) return <VerifyEmailStep email={verifying} onVerified={onSignedIn} />;

  return (
    <div className="space-y-5">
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
        {/* No prefetch: it would fetch and parse these pages during the sheet's slide-up. */}
        <Link
          href="/forgot-password"
          prefetch={false}
          className="inline-block text-title-s text-secondary hover:underline"
        >
          Forgot password?
        </Link>
        <Button type="submit" size="lg" loading={busy} className="w-full">
          Sign in
        </Button>
      </form>
      <OrDivider />
      <GoogleButton callbackURL={next} />
      <p className="text-center text-body-m text-muted">
        New to Pikzu?{' '}
        <Link
          prefetch={false}
          href={`/sign-up?next=${encodeURIComponent(next)}`}
          className="text-title-s text-text underline-offset-4 hover:underline"
        >
          Create an account
        </Link>
      </p>
    </div>
  );
}
