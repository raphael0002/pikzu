'use client';

import { Eye, EyeOff } from 'lucide-react';
import { useEffect, useState, type InputHTMLAttributes } from 'react';
import { Alert, Button } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

/** Password input with a show/hide eye. */
export function PasswordInput({
  label,
  hint,
  ...props
}: InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string }) {
  const [visible, setVisible] = useState(false);
  return (
    <label className="block space-y-1">
      <span className="text-sm font-medium">{label}</span>
      <span className="relative block">
        <input
          {...props}
          type={visible ? 'text' : 'password'}
          className="tap w-full rounded-card border border-border bg-surface px-3 pr-12 outline-none focus:border-accent"
        />
        <button
          type="button"
          onClick={() => setVisible((v) => !v)}
          aria-label={visible ? 'Hide password' : 'Show password'}
          className="absolute inset-y-0 right-0 grid w-12 place-items-center text-muted hover:text-text"
        >
          {visible ? <EyeOff size={18} aria-hidden /> : <Eye size={18} aria-hidden />}
        </button>
      </span>
      {hint && <span className="block text-xs text-muted">{hint}</span>}
    </label>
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
      className="tap w-full rounded-card border border-border bg-surface px-3 text-center font-mono text-3xl tracking-[0.6em] outline-none focus:border-accent"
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
      className="text-sm text-muted underline disabled:no-underline disabled:opacity-60"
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
      <p className="text-sm text-muted">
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
      <Button type="submit" disabled={busy || code.length < 6} className="w-full">
        {busy ? 'Checking…' : 'Verify'}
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
        <span className="text-xs text-muted">Pikzu staff never ask for this code.</span>
      </div>
    </form>
  );
}
