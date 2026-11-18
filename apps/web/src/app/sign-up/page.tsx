'use client';

import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import posthog from 'posthog-js';
import { PasswordInput, VerifyEmailStep } from '@/components/auth-fields';
import { Alert, Button, Field, Page } from '@/components/ui';
import { authClient } from '@/lib/auth-client';

export default function SignUpPage() {
  const router = useRouter();
  const [sentTo, setSentTo] = useState<string>();
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);

  const submit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get('email'));
    setBusy(true);
    setError(undefined);
    const { error: failure } = await authClient.signUp.email({
      name: String(form.get('name')),
      email,
      password: String(form.get('password')),
      callbackURL: '/',
    });
    setBusy(false);
    if (failure) {
      setError(failure.message ?? 'Could not create the account.');
      return;
    }
    posthog.capture('sign_up_completed', { method: 'email_password' });
    setSentTo(email);
  };

  if (sentTo) {
    return (
      <Page title="Verify your email">
        <VerifyEmailStep
          email={sentTo}
          onVerified={() => {
            router.replace('/');
            router.refresh();
          }}
        />
      </Page>
    );
  }

  return (
    <Page title="Create your account">
      {error && <Alert tone="error">{error}</Alert>}
      <form onSubmit={submit} className="space-y-4">
        <Field label="Full name" name="name" autoComplete="name" required minLength={2} />
        <Field label="Email" name="email" type="email" autoComplete="email" required />
        <PasswordInput
          label="Password"
          name="password"
          autoComplete="new-password"
          required
          minLength={10}
          maxLength={128}
          hint="At least 10 characters. Avoid passwords you use elsewhere."
        />
        <Button type="submit" disabled={busy} className="w-full">
          {busy ? 'Creating…' : 'Create account'}
        </Button>
      </form>
      <Button
        variant="secondary"
        className="w-full"
        onClick={() => authClient.signIn.social({ provider: 'google', callbackURL: '/' })}
      >
        Continue with Google
      </Button>
      <p className="text-sm text-muted">
        Already have an account?{' '}
        <Link href="/sign-in" className="text-text underline">
          Sign in
        </Link>
      </p>
    </Page>
  );
}
