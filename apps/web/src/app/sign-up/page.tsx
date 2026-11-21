'use client';

import { useAppConfig } from '@/lib/config';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState, type FormEvent } from 'react';
import { PasswordInput, VerifyEmailStep } from '@/components/auth-fields';
import { AuthShell, GoogleButton, OrDivider } from '@/components/auth-shell';
import { Alert, Button, ButtonLink, Field } from '@/components/ui';
import { authClient } from '@/lib/auth-client';

export default function SignUpPage() {
  const router = useRouter();
  const cfg = useAppConfig();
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
    setSentTo(email);
  };

  if (sentTo) {
    return (
      <AuthShell title="Verify your email" subtitle="One quick step and your account is ready.">
        <VerifyEmailStep
          email={sentTo}
          onVerified={() => {
            router.replace('/');
            router.refresh();
          }}
        />
      </AuthShell>
    );
  }

  if (!cfg.signups)
    return (
      <AuthShell title="Sign-ups are paused" subtitle="We’ll be back shortly.">
        <Alert tone="info">
          New accounts are paused for a short while. If you already have an account, you can sign in.
        </Alert>
        <ButtonLink href="/sign-in" size="lg" className="w-full">
          Sign in
        </ButtonLink>
      </AuthShell>
    );

  return (
    <AuthShell title="Create your account" subtitle="Buy safely and sell your closet in minutes.">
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
        <Button type="submit" size="lg" loading={busy} className="w-full">
          Create account
        </Button>
      </form>
      <OrDivider />
      <GoogleButton callbackURL="/" />
      <p className="text-center text-body-m text-muted">
        Already have an account?{' '}
        <Link href="/sign-in" className="text-title-s text-text underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
      <p className="text-center text-body-s text-muted">
        By creating an account you agree to the{' '}
        <Link href="/terms" className="underline hover:text-text">
          terms
        </Link>{' '}
        and{' '}
        <Link href="/privacy" className="underline hover:text-text">
          privacy policy
        </Link>
        .
      </p>
    </AuthShell>
  );
}
