'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useState, type InputHTMLAttributes } from 'react';
import { Alert, Button, Field } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

/** Password input with a show/hide eye. */
export function PasswordInput({
  label,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <Field
      {...props}
      label={label}
      hint={hint}
      type={visible ? 'text' : 'password'}
      end={
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          aria-pressed={visible}
          className="press grid size-12 place-items-center rounded-full text-muted hover:text-text"
        >
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      }
    />
  );
}

/** One input for the 6-digit code: digits only, autofill from the email, big and spaced. */
export function CodeInput({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value.replace(/\D/g, '').slice(0, 6))}
      inputMode="numeric"
      autoComplete="one-time-code"
      aria-label="6-digit code"
      placeholder="••••••"
      className="h-16 w-full rounded-md border border-border-strong bg-surface px-3 text-center font-mono text-headline-l tracking-[0.6em] tabular-nums outline-none transition-[border-color,box-shadow] duration-150 focus:border-secondary focus:ring-2 focus:ring-secondary/25"
      autoFocus
    />
  );
}

/** "Resend code" with a 60 s cooldown. */
export function ResendCode({ onResend }: { onResend: () => Promise<unknown> }) {
  const [left, setLeft] = useState(60);
  useEffect(() => {
    if (left <= 0) return undefined;
    const id = setTimeout(() => setLeft((n) => n - 1), 1000);
    return () => clearTimeout(id);
  }, [left]);
  return (
    <button
      type="button"
      disabled={left > 0}
      onClick={() => {
        setLeft(60);
        void onResend().catch(() => undefined);
      }}
      className="text-title-s text-secondary hover:underline disabled:text-muted disabled:no-underline tabular-nums"
    >
      {left > 0 ? `Resend code in ${left}s` : 'Resend code'}
    </button>
  );
}

export const CODE_ERRORS: Record<string, string> = {
  INVALID_OTP: 'That code isn’t right. Check the email and try again.',
  OTP_EXPIRED: 'That code has expired. Send a new one.',
  TOO_MANY_ATTEMPTS: 'Too many wrong codes. Send a new one.',
};

/** Verify an email with the emailed code; signs the user in on success. */
export function VerifyEmailStep({ email, onVerified }: { email: string; onVerified: () => void }) {
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const [busy, setBusy] = useState(false);
  const submit = async (otp: string) => {
    setBusy(true);
    setError(undefined);
    try {
      await api('/auth/email-otp/verify-email', { method: 'POST', json: { email, otp } });
      onVerified();
    } catch (e) {
      const c = (e as { code?: string }).code;
      setError((c && CODE_ERRORS[c]) ?? errorMessage(e));
    } finally {
      setBusy(false);
    }
  };
  return (
    <form
      className="space-y-4"
      onSubmit={(e) => {
        e.preventDefault();
        if (code.length === 6) void submit(code);
      }}
    >
      <p className="text-body-m text-muted">
        Enter the 6-digit code we sent to <span className="text-text">{email}</span>. It expires in 10
        minutes.
      </p>
      <CodeInput
        value={code}
        onChange={(v) => {
          setCode(v);
          if (v.length === 6) void submit(v);
        }}
      />
      {error && <Alert tone="error">{error}</Alert>}
      <Button type="submit" size="lg" loading={busy} disabled={code.length < 6} className="w-full">
        Verify
      </Button>
      <div className="flex items-center justify-between">
        <ResendCode
          onResend={() =>
            api('/auth/email-otp/send-verification-otp', {
              method: 'POST',
              json: { email, type: 'email-verification' },
            })
          }
        />
        <span className="text-body-s text-muted">Pikzu staff never ask for this code.</span>
      </div>
    </form>
  );
}
