'use client';

import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { CODE_ERRORS, CodeInput, PasswordInput, ResendCode } from '@/components/auth-fields';
import { Alert, Button, Field, Page } from '@/components/ui';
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
      <Page title="Password changed">
        <Alert tone="success">Your password is changed and every device was signed out.</Alert>
        <Link href="/sign-in" className="underline">
          Sign in
        </Link>
      </Page>
    );
  }
  return (
    <Page title="Reset your password">
      {error && <Alert tone="error">{error}</Alert>}
      {!email ? (
        <form onSubmit={requestCode} className="space-y-4">
          <Field label="Account email" name="email" type="email" autoComplete="email" required />
          <Button type="submit" disabled={busy} className="w-full">
            {busy ? 'Sending…' : 'Send code'}
          </Button>
        </form>
      ) : (
        <form onSubmit={reset} className="space-y-4">
          <p className="text-sm text-muted">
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
          <Button type="submit" disabled={busy || code.length < 6} className="w-full">
            {busy ? 'Saving…' : 'Save new password'}
          </Button>
          <ResendCode onResend={() => send(email)} />
        </form>
      )}
    </Page>
  );
}
