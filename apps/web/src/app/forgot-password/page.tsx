'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { CODE_ERRORS, CodeInput, PasswordInput, ResendCode } from '@/components/auth-fields';
import { AuthShell } from '@/components/auth-shell';
import { Alert, Button, ButtonLink, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

/** Forgotten password: email, then the 6-digit code and a new password. Every device is signed out. */
export default function ForgotPasswordPage() {
  const [email, setEmail] = useState<string>();
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [done, setDone] = useState(false);
  const [busy, setBusy] = useState(false);

  const send = (to: string) =>
    api('/auth/email-otp/request-password-reset', { method: 'POST', json: { email: to } });
  const requestCode = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const to = String(new FormData(e.currentTarget).get('email')).trim();
    setBusy(true);
    setError(undefined);
    try {
      await send(to);
      setEmail(to);
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setBusy(false);
    }
  };
  const reset = async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const password = String(new FormData(e.currentTarget).get('password'));
    setBusy(true);
    setError(undefined);
    try {
      await api('/auth/email-otp/reset-password', { method: 'POST', json: { email, otp: code, password } });
      setDone(true);
    } catch (err) {
      const c = (err as { code?: string }).code;
      setError((c && CODE_ERRORS[c]) ?? errorMessage(err));
    } finally {
      setBusy(false);
    }
  };

  if (done) {
    return (
      <AuthShell title="Password changed">
        <Alert tone="success">Your password is changed and every device was signed out.</Alert>
        <ButtonLink href="/sign-in" size="lg" className="w-full">
          Sign in
        </ButtonLink>
      </AuthShell>
    );
  }
  return (
    <AuthShell
      title="Reset your password"
      subtitle={email ? undefined : 'We’ll email you a 6-digit code to set a new one.'}
    >
      {error && <Alert tone="error">{error}</Alert>}
      {!email ? (
        <form onSubmit={requestCode} className="space-y-4">
          <Field label="Account email" name="email" type="email" autoComplete="email" required />
          <Button type="submit" size="lg" loading={busy} className="w-full">
            Send code
          </Button>
        </form>
      ) : (
        <form onSubmit={reset} className="space-y-4">
          <p className="text-body-m text-muted">
            If <span className="text-text">{email}</span> has an account, we sent it a 6-digit code.
          </p>
          <CodeInput value={code} onChange={setCode} />
          <PasswordInput
            label="New password"
            name="password"
            autoComplete="new-password"
            required
            minLength={10}
            maxLength={128}
            hint="At least 10 characters."
          />
          <Button type="submit" size="lg" loading={busy} disabled={code.length < 6} className="w-full">
            Save new password
          </Button>
          <ResendCode onResend={() => send(email)} />
        </form>
      )}
      <p className="text-center text-body-m text-muted">
        Remembered it?{' '}
        <Link href="/sign-in" className="text-title-s text-text underline-offset-4 hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
