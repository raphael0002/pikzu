'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import { ChevronDown, ImagePlus, LifeBuoy, Loader2, MessageSquarePlus, Search, X } from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Suspense, useMemo, useState, type FormEvent } from 'react';
import posthog from 'posthog-js';
import { Alert, Button, Card } from '@/components/ui';
import { ApiError, api, errorMessage } from '@/lib/api';
import { uploadImage } from '@/lib/upload';

const CATEGORIES: { key: string; label: string; hint: string }[] = [
  { key: 'order', label: 'An order', hint: 'Status, changes, cancelling' },
  { key: 'delivery', label: 'Delivery', hint: 'Late, lost or damaged' },
  { key: 'payment', label: 'Payment or refund', hint: 'eSewa, Khalti, COD, refunds' },
  { key: 'listing', label: 'Selling', hint: 'Listings, payouts, verification' },
  { key: 'account', label: 'My account', hint: 'Sign-in, profile, privacy' },
  { key: 'safety', label: 'Safety or scam', hint: 'Report a person or a scam' },
  { key: 'complaint', label: 'A formal complaint', hint: 'Answered within 15 days by law' },
  { key: 'other', label: 'Something else', hint: '' },
];

const FAQ: [string, string][] = [
  [
    'When does the seller get paid?',
    'After delivery, once you confirm the item or the claim window ends. The money then goes out in the seller’s next payout.',
  ],
  [
    'The item is not what the video showed',
    'Open the order and tap “Report a problem” before the claim window ends. A short unboxing video settles most claims quickly. If the claim is accepted you get a full refund.',
  ],
  [
    'My order hasn’t arrived',
    'Open the order to see the courier’s latest update. If it is late, message the seller from the order, or open a ticket below.',
  ],
  [
    'How do offers work?',
    'If the seller marked the item “Open to offers”, tap Make offer. The seller can accept, counter or decline. Accepted offers are held for 24 hours.',
  ],
  [
    'How do I get verified as a seller?',
    'In the app: You → Seller hub → Verification. Add your legal name, ID and a photo of your ID. We review within 2 working days.',
  ],
  [
    'Someone asked me to pay outside Pikzu',
    'Don’t. Payments outside Pikzu are not protected. Report the chat from its menu, and open a Safety ticket here.',
  ],
];

interface TicketRow {
  id: string;
  number: number;
  subject: string;
  category: string;
  status: 'open' | 'waiting_on_user' | 'resolved' | 'closed';
  lastMessageAt: string;
  lastFrom: 'user' | 'staff';
}
interface Ticket extends TicketRow {
  messages: { id: string; fromStaff: boolean; body: string; createdAt: string; attachments?: string[] }[];
}
const STATUS: Record<TicketRow['status'], { label: string; tone: string }> = {
  open: { label: 'With our team', tone: 'bg-accent/15 text-accent' },
  waiting_on_user: { label: 'Reply needed', tone: 'bg-amber-500/15 text-amber-300' },
  resolved: { label: 'Resolved', tone: 'bg-emerald-500/15 text-emerald-300' },
  closed: { label: 'Closed', tone: 'bg-surface text-muted' },
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Help desk: answers first, then a ticket form and the customer's tickets with their threads. */
function HelpInner() {
  const params = useSearchParams();
  const [find, setFind] = useState('');
  const [open, setOpen] = useState<string | null>(params.get('ticket'));
  const [composing, setComposing] = useState(false);
  const client = useQueryClient();

  const faq = useMemo(() => {
    const words = find.toLowerCase().split(/\s+/).filter(Boolean);
    return FAQ.filter(([q, a]) => words.every((w) => `${q} ${a}`.toLowerCase().includes(w)));
  }, [find]);
  const tickets = useQuery({
    queryKey: ['my-tickets'],
    queryFn: () => api<TicketRow[]>('/support/tickets'),
    retry: false,
  });
  const signedOut = tickets.error instanceof ApiError && tickets.error.status === 401;

  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-8">
      <header className="space-y-3">
        <div className="flex items-center gap-3">
          <span className="grid size-12 place-items-center rounded-2xl bg-accent text-accent-ink">
            <LifeBuoy size={24} aria-hidden />
          </span>
          <div>
            <h1 className="text-2xl font-bold">Help desk</h1>
            <p className="text-sm text-muted">Answers, and a real person when you need one.</p>
          </div>
        </div>
        <label className="flex items-center gap-2 rounded-card bg-surface px-4">
          <Search size={18} className="text-muted" aria-hidden />
          <input
            value={find}
            onChange={(e) => setFind(e.target.value)}
            placeholder="Search help: refund, delivery, offer…"
            className="tap w-full bg-transparent outline-none placeholder:text-muted"
            aria-label="Search help"
          />
        </label>
      </header>

      <section className="space-y-2" aria-labelledby="faq">
        <h2 id="faq" className="font-semibold">
          Common questions
        </h2>
        {faq.map(([q, a]) => (
          <details key={q} className="group rounded-card bg-surface p-4">
            <summary className="flex cursor-pointer list-none items-center justify-between gap-3 font-medium">
              {q}
              <ChevronDown size={18} className="shrink-0 transition group-open:rotate-180" aria-hidden />
            </summary>
            <p className="mt-2 text-sm leading-relaxed text-muted">{a}</p>
          </details>
        ))}
        {faq.length === 0 && <p className="text-sm text-muted">No answer matches. Open a ticket below.</p>}
      </section>

      <section className="space-y-3" aria-labelledby="tickets">
        <div className="flex items-center justify-between gap-3">
          <h2 id="tickets" className="font-semibold">
            Your tickets
          </h2>
          {!signedOut && (
            <Button onClick={() => setComposing((v) => !v)}>
              <span className="inline-flex items-center gap-2">
                <MessageSquarePlus size={18} aria-hidden /> New ticket
              </span>
            </Button>
          )}
        </div>
        {signedOut && (
          <Card>
            <p className="text-sm">
              <Link className="underline" href="/sign-in?next=/help">
                Sign in
              </Link>{' '}
              to open a ticket and see replies from our team.
            </p>
          </Card>
        )}
        {composing && (
          <NewTicket
            onDone={(id) => {
              setComposing(false);
              setOpen(id);
              void client.invalidateQueries({ queryKey: ['my-tickets'] });
            }}
          />
        )}
        {tickets.data?.length === 0 && !composing && <p className="text-sm text-muted">No tickets yet.</p>}
        <ul className="space-y-2">
          {tickets.data?.map((t) => (
            <li key={t.id} className="rounded-card bg-surface">
              <button
                type="button"
                onClick={() => setOpen(open === t.id ? null : t.id)}
                aria-expanded={open === t.id}
                className="flex w-full items-center gap-3 p-4 text-left"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate font-medium">{t.subject}</span>
                  <span className="block text-xs text-muted">
                    #{t.number} · updated {when(t.lastMessageAt)}
                  </span>
                </span>
                <span className={clsx('shrink-0 rounded-full px-3 py-1 text-xs', STATUS[t.status].tone)}>
                  {STATUS[t.status].label}
                </span>
              </button>
              {open === t.id && <Thread id={t.id} />}
            </li>
          ))}
        </ul>
      </section>

      <p className="text-xs text-muted">
        Formal complaints are answered within 15 days, as the E-commerce Act requires. See the{' '}
        <Link className="underline" href="/about">
          company details
        </Link>
        ,{' '}
        <Link className="underline" href="/terms">
          terms
        </Link>{' '}
        and{' '}
        <Link className="underline" href="/privacy">
          privacy policy
        </Link>
        .
      </p>
    </div>
  );
}

const MAX_PHOTOS = 4;

/** Photos for a ticket or reply: uploaded to Cloudinary as soon as they are chosen. */
function usePhotos() {
  const [urls, setUrls] = useState<string[]>([]);
  const [uploading, setUploading] = useState(0);
  const [problem, setProblem] = useState<string | null>(null);
  const add = (files: FileList | null) => {
    if (!files) return;
    setProblem(null);
    const room = MAX_PHOTOS - urls.length - uploading;
    [...files].slice(0, Math.max(room, 0)).forEach((file) => {
      setUploading((n) => n + 1);
      uploadImage(file, 'support')
        .then((url) => setUrls((u) => [...u, url]))
        .catch((e: unknown) => setProblem(e instanceof Error ? e.message : 'Photo upload failed.'))
        .finally(() => setUploading((n) => n - 1));
    });
  };
  return {
    urls,
    uploading,
    problem,
    add,
    remove: (url: string) => setUrls((u) => u.filter((x) => x !== url)),
    clear: () => setUrls([]),
  };
}

function AttachPhotos({ photos }: { photos: ReturnType<typeof usePhotos> }) {
  const count = photos.urls.length + photos.uploading;
  return (
    <div className="space-y-2">
      {count > 0 && (
        <ul className="flex flex-wrap gap-2">
          {photos.urls.map((url) => (
            <li key={url} className="relative">
              <img src={url} alt="Attached photo" className="size-20 rounded-xl object-cover" />
              <button
                type="button"
                onClick={() => photos.remove(url)}
                aria-label="Remove photo"
                className="absolute right-1 top-1 grid size-6 place-items-center rounded-full bg-black/60 text-white"
              >
                <X className="size-4" />
              </button>
            </li>
          ))}
          {Array.from({ length: photos.uploading }, (_, i) => (
            <li key={`up-${i}`} className="grid size-20 place-items-center rounded-xl bg-bg">
              <Loader2 className="size-5 animate-spin text-muted" aria-label="Uploading" />
            </li>
          ))}
        </ul>
      )}
      {count < MAX_PHOTOS && (
        <label className="tap inline-flex cursor-pointer items-center gap-2 rounded-full border border-border px-4 text-sm font-medium hover:bg-bg">
          <ImagePlus className="size-4" />
          {count === 0 ? 'Add photos' : 'Add another photo'}
          <input
            type="file"
            accept="image/jpeg,image/png,image/webp"
            multiple
            className="sr-only"
            onChange={(e) => {
              photos.add(e.target.files);
              e.target.value = '';
            }}
          />
        </label>
      )}
      <p className="text-xs text-muted">Screenshots or photos help us sort it faster. Up to {MAX_PHOTOS}.</p>
      {photos.problem && <Alert tone="error">{photos.problem}</Alert>}
    </div>
  );
}

function NewTicket({ onDone }: { onDone: (id: string) => void }) {
  const [category, setCategory] = useState('order');
  const photos = usePhotos();
  const create = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api<{ id: string }>('/support/tickets', { method: 'POST', json: body }),
    onSuccess: (t, { category }) => {
      posthog.capture('support_ticket_created', { ticket_category: String(category) });
      onDone(t.id);
    },
  });
  const submit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    create.mutate({
      category,
      subject: String(f.get('subject')).trim(),
      body: String(f.get('body')).trim(),
      attachments: photos.urls,
    });
  };
  return (
    <Card>
      <form onSubmit={submit} className="space-y-4">
        <label className="block space-y-1">
          <span className="text-sm font-medium">What is it about?</span>
          <select
            value={category}
            onChange={(e) => setCategory(e.target.value)}
            className="tap w-full rounded-card border border-border bg-bg px-3 outline-none focus:border-accent"
          >
            {CATEGORIES.map((c) => (
              <option key={c.key} value={c.key}>
                {c.label}
                {c.hint ? ` (${c.hint})` : ''}
              </option>
            ))}
          </select>
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Subject</span>
          <input
            name="subject"
            required
            minLength={3}
            maxLength={120}
            className="tap w-full rounded-card border border-border bg-bg px-3 outline-none focus:border-accent"
          />
        </label>
        <label className="block space-y-1">
          <span className="text-sm font-medium">Tell us what happened</span>
          <textarea
            name="body"
            required
            minLength={2}
            maxLength={4000}
            rows={5}
            placeholder="Order number, what you expected, what happened instead…"
            className="w-full rounded-card border border-border bg-bg p-3 outline-none focus:border-accent"
          />
        </label>
        <AttachPhotos photos={photos} />
        {create.isError && <Alert tone="error">{errorMessage(create.error)}</Alert>}
        <Button type="submit" disabled={create.isPending || photos.uploading > 0}>
          {create.isPending ? 'Sending…' : 'Send to our team'}
        </Button>
      </form>
    </Card>
  );
}

function Thread({ id }: { id: string }) {
  const client = useQueryClient();
  const [body, setBody] = useState('');
  const photos = usePhotos();
  const ticket = useQuery({
    queryKey: ['my-ticket', id],
    queryFn: () => api<Ticket>(`/support/tickets/${id}`),
    refetchInterval: 30_000,
  });
  const reply = useMutation({
    mutationFn: () =>
      api<Ticket>(`/support/tickets/${id}/messages`, {
        method: 'POST',
        json: { body, attachments: photos.urls },
      }),
    onSuccess: (t) => {
      setBody('');
      photos.clear();
      client.setQueryData(['my-ticket', id], t);
      void client.invalidateQueries({ queryKey: ['my-tickets'] });
    },
  });
  const close = useMutation({
    mutationFn: () => api<Ticket>(`/support/tickets/${id}/close`, { method: 'POST' }),
    onSuccess: (t) => {
      client.setQueryData(['my-ticket', id], t);
      void client.invalidateQueries({ queryKey: ['my-tickets'] });
    },
  });
  const t = ticket.data;
  if (!t) return <p className="px-4 pb-4 text-sm text-muted">Loading…</p>;
  return (
    <div className="space-y-3 border-t border-border p-4">
      <ol className="space-y-2">
        {t.messages.map((m) => (
          <li
            key={m.id}
            className={clsx(
              'max-w-[85%] rounded-2xl px-4 py-2 text-sm',
              m.fromStaff ? 'bg-bg' : 'ml-auto bg-[#5B4BD6] text-white',
            )}
          >
            <p className="mb-0.5 text-xs opacity-70">
              {m.fromStaff ? 'Pikzu Support' : 'You'} · {when(m.createdAt)}
            </p>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {!!m.attachments?.length && (
              <div className="mt-2 flex flex-wrap gap-2">
                {m.attachments.map((url) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer noopener">
                    <img src={url} alt="Attached photo" className="size-24 rounded-xl object-cover" />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {t.status !== 'closed' ? (
        <form
          className="space-y-2"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim().length >= 2) reply.mutate();
          }}
        >
          <textarea
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, 4000))}
            rows={3}
            placeholder="Write a reply"
            className="w-full rounded-card border border-border bg-bg p-3 text-sm outline-none focus:border-accent"
          />
          <AttachPhotos photos={photos} />
          {(reply.isError || close.isError) && (
            <Alert tone="error">{errorMessage(reply.error ?? close.error)}</Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              disabled={reply.isPending || photos.uploading > 0 || body.trim().length < 2}
            >
              Send reply
            </Button>
            <Button
              type="button"
              variant="secondary"
              disabled={close.isPending}
              onClick={() => close.mutate()}
            >
              Close ticket
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-sm text-muted">This ticket is closed. Open a new one if you need more help.</p>
      )}
    </div>
  );
}

export default function HelpPage() {
  return (
    <Suspense>
      <HelpInner />
    </Suspense>
  );
}
