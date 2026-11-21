'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  BadgeCheck,
  Check,
  FileText,
  Hourglass,
  Lock,
  ShieldCheck,
  Smartphone,
  TriangleAlert,
  Upload,
  Wallet,
  X,
} from 'lucide-react';
import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { Alert, Button, Field, FormSkeleton, Page, Select } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

interface Kyc {
  status: 'none' | 'pending' | 'verified' | 'rejected';
  note?: string | null;
}
const ID_TYPES = [
  ['citizenship', 'Citizenship certificate'],
  ['national_id', 'National ID card'],
  ['passport', 'Passport'],
  ['driving_license', 'Driving licence'],
] as const;
const STATUS = {
  none: {
    icon: Lock,
    tone: 'bg-surface-2 text-text',
    title: 'Not verified yet',
    body: 'Takes 2 minutes: your legal name, ID number and a photo of your ID.',
  },
  pending: {
    icon: Hourglass,
    tone: 'bg-progress/15 text-progress',
    title: 'In review',
    body: 'We check documents within 2 working days and tell you by notification.',
  },
  verified: {
    icon: BadgeCheck,
    tone: 'bg-protected/15 text-protected',
    title: 'You are verified',
    body: 'Your shop shows the verified badge.',
  },
  rejected: {
    icon: TriangleAlert,
    tone: 'bg-danger/12 text-danger',
    title: 'Not approved',
    body: 'Please send clearer photos of your ID.',
  },
};
const STEPS = ['Your details', 'Review', 'Verified'];
const stepOf = { none: 0, rejected: 0, pending: 1, verified: 2 } as const;

const PERKS = [
  { icon: BadgeCheck, title: 'Verified badge', body: 'On your shop and every item you list.' },
  { icon: Smartphone, title: 'Sell more', body: 'Phones, and items over Rs 15,000.' },
  { icon: Wallet, title: 'Smoother payouts', body: 'Fewer checks before money goes out.' },
];

const MAX_FILES = 4;
const ACCEPT = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];

/** Uploads one file to private storage through a presigned URL; returns its key. */
async function upload(file: File): Promise<string> {
  const target = await api<{ key: string; uploadUrl: string; headers: Record<string, string> }>(
    '/kyc/uploads',
    {
      method: 'POST',
      json: { contentType: file.type },
    },
  );
  const res = await fetch(target.uploadUrl, { method: 'PUT', headers: target.headers, body: file });
  if (!res.ok) throw new Error('Upload failed. Please try again.');
  return target.key;
}

/** Seller verification (KYC): status, what it unlocks, and the ID form with a drop zone. */
export default function VerificationPage() {
  const client = useQueryClient();
  const kyc = useQuery({ queryKey: ['kyc'], queryFn: () => api<Kyc>('/kyc') });
  const [files, setFiles] = useState<File[]>([]);
  const [dragging, setDragging] = useState(false);
  const submit = useMutation({
    meta: { inlineError: true },
    mutationFn: async (f: { legalName: string; idType: string; idNumber: string }) => {
      const documentKeys = await Promise.all(files.map(upload));
      return api('/kyc', { method: 'POST', json: { ...f, documentKeys } });
    },
    onSuccess: () => {
      setFiles([]);
      void client.invalidateQueries({ queryKey: ['kyc'] });
    },
  });
  const status = kyc.data?.status ?? 'none';
  const s = STATUS[status];
  const step = stepOf[status];

  const previews = useMemo(
    () => files.map((f) => (f.type.startsWith('image/') ? URL.createObjectURL(f) : null)),
    [files],
  );
  useEffect(() => () => previews.forEach((u) => u && URL.revokeObjectURL(u)), [previews]);

  const add = (list: FileList | null) => {
    const picked = Array.from(list ?? []).filter((f) => ACCEPT.includes(f.type));
    setFiles((cur) => [...cur, ...picked].slice(0, MAX_FILES));
  };
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit.mutate({
      legalName: String(f.get('legalName')).trim(),
      idType: String(f.get('idType')),
      idNumber: String(f.get('idNumber')).trim(),
    });
  };

  if (kyc.isPending)
    return (
      <Page title="Verification">
        <FormSkeleton fields={4} />
      </Page>
    );

  return (
    <Page title="Verification">
      <section className="animate-rise-in overflow-hidden rounded-card bg-surface shadow-e1">
        <div className="flex items-center gap-4 p-5">
          <span className={clsx('cookie flex size-14 shrink-0 items-center justify-center', s.tone)}>
            <s.icon size={24} aria-hidden />
          </span>
          <div className="min-w-0">
            <p className="text-title-l">{s.title}</p>
            <p className="text-body-m text-muted">
              {status === 'rejected' && kyc.data?.note ? kyc.data.note : s.body}
            </p>
          </div>
        </div>
        <ol className="flex border-t border-border" aria-label="Verification steps">
          {STEPS.map((label, i) => {
            const done = i < step || status === 'verified';
            const current = i === step && status !== 'verified';
            return (
              <li
                key={label}
                aria-current={current ? 'step' : undefined}
                className="flex flex-1 flex-col items-center gap-1.5 px-2 py-3.5 text-center"
              >
                <span
                  className={clsx(
                    'flex size-7 items-center justify-center rounded-full text-label transition-colors',
                    done
                      ? 'bg-protected text-white'
                      : current
                        ? 'bg-accent text-accent-ink'
                        : 'bg-surface-2 text-muted',
                  )}
                >
                  {done ? <Check size={15} strokeWidth={3} aria-hidden /> : i + 1}
                </span>
                <span className={clsx('text-label', done || current ? 'text-text' : 'text-muted')}>
                  {label}
                </span>
              </li>
            );
          })}
        </ol>
      </section>

      <ul className="stagger grid gap-3 sm:grid-cols-3" aria-label="What you get">
        {PERKS.map(({ icon: Icon, title, body }, i) => (
          <li key={title} style={{ ['--i' as string]: i }} className="rounded-card bg-surface p-4 shadow-e1">
            <Icon size={22} className="text-secondary" aria-hidden />
            <p className="mt-2 text-title-m">{title}</p>
            <p className="text-body-s text-muted">{body}</p>
          </li>
        ))}
      </ul>

      {(status === 'none' || status === 'rejected') && (
        <form onSubmit={onSubmit} className="animate-rise-in space-y-4 rounded-card bg-surface p-5 shadow-e1">
          <h2 className="text-title-l">Your ID</h2>
          <Field
            label="Legal name"
            hint="Exactly as on your ID."
            name="legalName"
            required
            minLength={3}
            maxLength={100}
            autoComplete="name"
          />
          <div className="grid gap-4 sm:grid-cols-2">
            <Select label="ID type" name="idType">
              {ID_TYPES.map(([k, v]) => (
                <option key={k} value={k}>
                  {v}
                </option>
              ))}
            </Select>
            <Field label="ID number" name="idNumber" required minLength={4} maxLength={30} />
          </div>

          <div className="space-y-2">
            <p className="text-title-s">Photos of your ID</p>
            {files.length < MAX_FILES && (
              <label
                onDragOver={(e) => {
                  e.preventDefault();
                  setDragging(true);
                }}
                onDragLeave={() => setDragging(false)}
                onDrop={(e) => {
                  e.preventDefault();
                  setDragging(false);
                  add(e.dataTransfer.files);
                }}
                className={clsx(
                  'flex cursor-pointer flex-col items-center gap-2 rounded-card border-2 border-dashed p-6 text-center transition-colors focus-within:ring-2 focus-within:ring-accent',
                  dragging ? 'border-accent bg-accent/10' : 'border-border-strong hover:bg-surface-2',
                )}
              >
                <span className="flex size-12 items-center justify-center rounded-full bg-surface-2">
                  <Upload size={20} aria-hidden />
                </span>
                <span className="text-title-s">
                  {files.length ? 'Add another photo' : 'Add the front and back of your ID'}
                </span>
                <span className="text-body-s text-muted">
                  Drop files here or choose them. JPG, PNG, WebP or PDF, up to {MAX_FILES}.
                </span>
                <input
                  type="file"
                  accept={ACCEPT.join(',')}
                  multiple
                  className="sr-only"
                  onChange={(e) => {
                    add(e.target.files);
                    e.target.value = '';
                  }}
                />
              </label>
            )}
            {files.length > 0 && (
              <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Chosen files">
                {files.map((f, i) => (
                  <li
                    key={`${f.name}-${i}`}
                    className="relative animate-scale-in overflow-hidden rounded-photo bg-surface-2"
                  >
                    {previews[i] ? (
                      <img src={previews[i]!} alt={f.name} className="aspect-[4/3] w-full object-cover" />
                    ) : (
                      <span className="flex aspect-[4/3] flex-col items-center justify-center gap-1 p-2 text-muted">
                        <FileText size={26} aria-hidden />
                        <span className="max-w-full truncate text-label">{f.name}</span>
                      </span>
                    )}
                    <button
                      type="button"
                      aria-label={`Remove ${f.name}`}
                      onClick={() => setFiles((cur) => cur.filter((_, j) => j !== i))}
                      className="press absolute right-1.5 top-1.5 grid size-7 place-items-center rounded-full bg-black/60 text-white"
                    >
                      <X size={15} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>

          <p className="flex items-start gap-2 text-body-s text-muted">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-protected" aria-hidden />
            Only Pikzu staff can see your documents. They are stored encrypted and never shown to buyers.
          </p>
          {submit.isError && <Alert tone="error">{errorMessage(submit.error)}</Alert>}
          <Button type="submit" size="lg" loading={submit.isPending} disabled={files.length === 0}>
            Submit for review
          </Button>
        </form>
      )}
    </Page>
  );
}
