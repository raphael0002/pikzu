'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ChevronDown,
  CreditCard,
  ImagePlus,
  LifeBuoy,
  Loader2,
  MessageSquarePlus,
  Search,
  ShieldCheck,
  ShoppingBag,
  Store,
  Truck,
  UserRound,
  X,
  type LucideIcon,
} from 'lucide-react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Fragment, Suspense, useMemo, useState, type FormEvent, type ReactNode } from 'react';
import {
  Alert,
  Button,
  ButtonLink,
  Card,
  Chip,
  ChipRow,
  EmptyState,
  Field,
  ListRowsSkeleton,
  SectionHeader,
  Select,
  TextArea,
} from '@/components/ui';
import { Img } from '@/components/ui/img';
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

type Topic = 'buying' | 'delivery' | 'payments' | 'selling' | 'safety' | 'account';
const TOPICS: { key: Topic; label: string; icon: LucideIcon; ticket: string }[] = [
  { key: 'buying', label: 'Buying', icon: ShoppingBag, ticket: 'order' },
  { key: 'delivery', label: 'Delivery', icon: Truck, ticket: 'delivery' },
  { key: 'payments', label: 'Payments', icon: CreditCard, ticket: 'payment' },
  { key: 'selling', label: 'Selling', icon: Store, ticket: 'listing' },
  { key: 'safety', label: 'Safety', icon: ShieldCheck, ticket: 'safety' },
  { key: 'account', label: 'Account', icon: UserRound, ticket: 'account' },
];

const FAQ: { topic: Topic; q: string; a: string }[] = [
  {
    topic: 'buying',
    q: 'How do offers work?',
    a: 'If the seller marked the item “Open to offers”, tap Make offer. The seller can accept, counter or decline. Accepted offers are held for 24 hours.',
  },
  {
    topic: 'buying',
    q: 'Can I buy several items from one shop together?',
    a: 'Yes. In Make offer, add up to 5 items from the same shop to a bundle and offer one price for all of them.',
  },
  {
    topic: 'buying',
    q: 'What is Buyer Protection?',
    a: 'Your money is held by Pikzu, not the seller, until you confirm the item arrived as shown. If it didn’t, report a problem from the order before the claim window ends.',
  },
  {
    topic: 'delivery',
    q: 'My order hasn’t arrived',
    a: 'Open the order to see the courier’s latest update. If it is late, message the seller from the order, or open a ticket below.',
  },
  {
    topic: 'delivery',
    q: 'The item is not what the video showed',
    a: 'Open the order and tap “Report a problem” before the claim window ends. A short unboxing video settles most claims quickly. If the claim is accepted you get a full refund.',
  },
  {
    topic: 'payments',
    q: 'How can I pay?',
    a: 'With eSewa or Khalti, or cash on delivery from shops that accept it. With cash on delivery you pay the courier after checking the item.',
  },
  {
    topic: 'payments',
    q: 'Why is cash on delivery paused for me?',
    a: 'Cash on delivery depends on your order history. Pay by wallet for now; it unlocks again as you complete orders. You can see the status under You.',
  },
  {
    topic: 'payments',
    q: 'When does the seller get paid?',
    a: 'After delivery, once you confirm the item or the claim window ends. The money then goes out in the seller’s next payout.',
  },
  {
    topic: 'selling',
    q: 'How do I get verified as a seller?',
    a: 'In the app: You → Seller hub → Verification. Add your legal name, ID and a photo of your ID. We review within 2 working days.',
  },
  {
    topic: 'selling',
    q: 'How do boosts work?',
    a: 'From Seller hub → Promotions, boost an item for 6 hours, 24 hours or 3 days. Pikzu reviews it first; it then shows as Sponsored in the feed and in browse grids.',
  },
  {
    topic: 'safety',
    q: 'Someone asked me to pay outside Pikzu',
    a: 'Don’t. Payments outside Pikzu are not protected. Report the chat from its menu, and open a Safety ticket here.',
  },
  {
    topic: 'safety',
    q: 'Why am I seeing an ad?',
    a: 'Sponsored items and banners are paid for by shops or partners and reviewed by Pikzu before they run. Tap “Sponsored” on any ad to see who promoted it.',
  },
  {
    topic: 'account',
    q: 'How do I turn notifications on or off?',
    a: 'Go to You → Display & preferences → Push notifications. The switch works per device; if your browser blocks notifications, allow them for this site in the address bar.',
  },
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
  open: { label: 'With our team', tone: 'bg-accent text-accent-ink' },
  waiting_on_user: { label: 'Reply needed', tone: 'bg-progress/12 text-progress' },
  resolved: { label: 'Resolved', tone: 'bg-protected/12 text-protected' },
  closed: { label: 'Closed', tone: 'bg-surface-2 text-muted' },
};
const when = (iso: string) =>
  new Date(iso).toLocaleString('en-GB', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
  });

/** Marks the searched words inside [text]. */
function Highlight({ text, words }: { text: string; words: string[] }): ReactNode {
  if (!words.length) return text;
  const re = new RegExp(`(${words.map((w) => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})`, 'gi');
  return text.split(re).map((part, i) =>
    i % 2 ? (
      <mark key={i} className="rounded-sm bg-accent/40 text-inherit">
        {part}
      </mark>
    ) : (
      <Fragment key={i}>{part}</Fragment>
    ),
  );
}

/** Help desk (§6.17): searchable answers grouped by topic, then tickets with their threads. */
function HelpInner() {
  const params = useSearchParams();
  const [find, setFind] = useState('');
  const [topic, setTopic] = useState<Topic | null>(null);
  const [open, setOpen] = useState<string | null>(params.get('ticket'));
  const [composing, setComposing] = useState<string | null>(null);
  const client = useQueryClient();

  const words = useMemo(() => find.toLowerCase().split(/\s+/).filter(Boolean), [find]);
  const faq = useMemo(
    () =>
      FAQ.filter(
        (f) => (!topic || f.topic === topic) && words.every((w) => `${f.q} ${f.a}`.toLowerCase().includes(w)),
      ),
    [words, topic],
  );
  const grouped = TOPICS.map((t) => ({ ...t, items: faq.filter((f) => f.topic === t.key) })).filter(
    (g) => g.items.length,
  );
  const tickets = useQuery({
    queryKey: ['my-tickets'],
    queryFn: () => api<TicketRow[]>('/support/tickets'),
    retry: false,
  });
  const signedOut = tickets.error instanceof ApiError && tickets.error.status === 401;
  const ticketFor = topic ? (TOPICS.find((t) => t.key === topic)?.ticket ?? 'order') : 'order';

  return (
    <div className="mx-auto w-full max-w-3xl space-y-8 px-4 pb-12 pt-5 sm:px-6 lg:pt-8">
      <header className="relative animate-rise-in overflow-hidden rounded-card bg-surface p-5 shadow-e1 sm:p-7">
        <div className="prism absolute inset-0 opacity-25" aria-hidden />
        <div className="relative space-y-4">
          <div className="flex items-center gap-3">
            <span className="cookie flex size-12 shrink-0 items-center justify-center bg-accent text-accent-ink">
              <LifeBuoy size={22} aria-hidden />
            </span>
            <div>
              <h1 className="text-headline-l">Help desk</h1>
              <p className="text-body-m text-muted">Answers, and a real person when you need one.</p>
            </div>
          </div>
          <label className="flex h-13 items-center gap-2.5 rounded-full bg-surface px-4 shadow-e1 focus-within:ring-2 focus-within:ring-accent">
            <Search size={19} className="shrink-0 text-muted" aria-hidden />
            <input
              type="search"
              value={find}
              onChange={(e) => setFind(e.target.value)}
              placeholder="Search help: refund, delivery, offer…"
              className="h-full w-full bg-transparent text-body-l outline-none placeholder:text-muted"
              aria-label="Search help"
            />
          </label>
        </div>
      </header>

      <section className="space-y-4" aria-labelledby="faq">
        <SectionHeader id="faq" title="Common questions" />
        <ChipRow label="Help topics">
          <Chip selected={!topic} onClick={() => setTopic(null)}>
            All
          </Chip>
          {TOPICS.map(({ key, label, icon: Icon }) => (
            <Chip
              key={key}
              selected={topic === key}
              icon={<Icon size={15} aria-hidden />}
              onClick={() => setTopic(topic === key ? null : key)}
            >
              {label}
            </Chip>
          ))}
        </ChipRow>
        <p className="sr-only" aria-live="polite">
          {faq.length} {faq.length === 1 ? 'answer' : 'answers'}
        </p>
        {grouped.map((g) => (
          <div key={g.key} className="space-y-2">
            {!topic && <h3 className="pt-2 text-label uppercase text-muted">{g.label}</h3>}
            <div className="stagger space-y-2">
              {g.items.map((f, i) => (
                <details
                  key={f.q}
                  style={{ ['--i' as string]: i }}
                  className="group rounded-card bg-surface shadow-e1 open:shadow-e2"
                >
                  <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-title-s [&::-webkit-details-marker]:hidden">
                    <span>
                      <Highlight text={f.q} words={words} />
                    </span>
                    <ChevronDown
                      size={18}
                      className="shrink-0 text-muted transition-transform duration-300 ease-enter group-open:rotate-180"
                      aria-hidden
                    />
                  </summary>
                  <p className="px-4 pb-4 text-body-m leading-relaxed text-muted">
                    <Highlight text={f.a} words={words} />
                  </p>
                </details>
              ))}
            </div>
          </div>
        ))}
        {faq.length === 0 && (
          <EmptyState
            icon={Search}
            title="No answer matches"
            body="Try other words, or ask our team directly."
            action={
              !signedOut ? (
                <Button
                  onClick={() => setComposing(ticketFor)}
                  icon={<MessageSquarePlus size={18} aria-hidden />}
                >
                  Open a ticket
                </Button>
              ) : undefined
            }
            compact
          />
        )}
      </section>

      <section className="space-y-3" aria-labelledby="tickets">
        <SectionHeader
          id="tickets"
          title="Your tickets"
          action={
            !signedOut && (
              <Button
                variant={composing ? 'tonal' : 'primary'}
                icon={<MessageSquarePlus size={18} aria-hidden />}
                onClick={() => setComposing((v) => (v ? null : ticketFor))}
              >
                {composing ? 'Cancel' : 'New ticket'}
              </Button>
            )
          }
        />
        {signedOut && (
          <Card className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-body-m">Sign in to open a ticket and see replies from our team.</p>
            <ButtonLink href="/sign-in?next=/help">Sign in</ButtonLink>
          </Card>
        )}
        {composing && (
          <NewTicket
            initialCategory={composing}
            onDone={(id) => {
              setComposing(null);
              setOpen(id);
              void client.invalidateQueries({ queryKey: ['my-tickets'] });
            }}
          />
        )}
        {tickets.isPending && <ListRowsSkeleton rows={2} />}
        {tickets.data?.length === 0 && !composing && (
          <p className="text-body-m text-muted">No tickets yet.</p>
        )}
        <ul className="stagger space-y-2">
          {tickets.data?.map((t, i) => (
            <li
              key={t.id}
              style={{ ['--i' as string]: i }}
              className="overflow-hidden rounded-card bg-surface shadow-e1"
            >
              <button
                type="button"
                onClick={() => setOpen(open === t.id ? null : t.id)}
                aria-expanded={open === t.id}
                className="press flex min-h-16 w-full items-center gap-3 p-4 text-left hover:bg-surface-2"
              >
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-title-s">{t.subject}</span>
                  <span className="block text-body-s text-muted tabular-nums">
                    #{t.number} · updated {when(t.lastMessageAt)}
                  </span>
                </span>
                <span className={clsx('shrink-0 rounded-full px-3 py-1 text-label', STATUS[t.status].tone)}>
                  {STATUS[t.status].label}
                </span>
                <ChevronDown
                  size={18}
                  className={clsx(
                    'shrink-0 text-muted transition-transform duration-300 ease-enter',
                    open === t.id && 'rotate-180',
                  )}
                  aria-hidden
                />
              </button>
              {open === t.id && <Thread id={t.id} />}
            </li>
          ))}
        </ul>
      </section>

      <p className="text-body-s text-muted">
        Formal complaints are answered within 15 days, as the E-commerce Act requires. See the{' '}
        <Link className="underline hover:text-text" href="/about">
          company details
        </Link>
        ,{' '}
        <Link className="underline hover:text-text" href="/terms">
          terms
        </Link>{' '}
        and{' '}
        <Link className="underline hover:text-text" href="/privacy">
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
            <li key={url} className="relative animate-scale-in">
              <Img
                src={url}
                alt="Attached photo"
                width={80}
                height={80}
                className="size-20 rounded-photo object-cover"
              />
              <button
                type="button"
                onClick={() => photos.remove(url)}
                aria-label="Remove photo"
                className="press absolute right-1 top-1 grid size-7 place-items-center rounded-full bg-black/60 text-white"
              >
                <X size={15} aria-hidden />
              </button>
            </li>
          ))}
          {Array.from({ length: photos.uploading }, (_, i) => (
            <li key={`up-${i}`} className="skeleton grid size-20 place-items-center rounded-photo">
              <Loader2 size={20} className="animate-spin text-muted" aria-label="Uploading" />
            </li>
          ))}
        </ul>
      )}
      {count < MAX_PHOTOS && (
        <label className="press inline-flex h-11 cursor-pointer items-center gap-2 rounded-full bg-surface-2 px-4 text-title-s hover:bg-surface-3 focus-within:ring-2 focus-within:ring-accent">
          <ImagePlus size={17} aria-hidden />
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
      <p className="text-body-s text-muted">
        Screenshots or photos help us sort it faster. Up to {MAX_PHOTOS}.
      </p>
      {photos.problem && <Alert tone="error">{photos.problem}</Alert>}
    </div>
  );
}

function NewTicket({ onDone, initialCategory }: { onDone: (id: string) => void; initialCategory: string }) {
  const [category, setCategory] = useState(initialCategory);
  const photos = usePhotos();
  const create = useMutation({
    meta: { inlineError: true },
    mutationFn: (body: Record<string, unknown>) =>
      api<{ id: string }>('/support/tickets', { method: 'POST', json: body }),
    onSuccess: (t) => onDone(t.id),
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
    <Card className="animate-rise-in">
      <form onSubmit={submit} className="space-y-4">
        <Select label="What is it about?" value={category} onChange={(e) => setCategory(e.target.value)}>
          {CATEGORIES.map((c) => (
            <option key={c.key} value={c.key}>
              {c.label}
              {c.hint ? ` (${c.hint})` : ''}
            </option>
          ))}
        </Select>
        <Field label="Subject" name="subject" required minLength={3} maxLength={120} />
        <TextArea
          label="Tell us what happened"
          name="body"
          required
          minLength={2}
          maxLength={4000}
          rows={5}
          placeholder="Order number, what you expected, what happened instead…"
        />
        <AttachPhotos photos={photos} />
        {create.isError && <Alert tone="error">{errorMessage(create.error)}</Alert>}
        <Button type="submit" loading={create.isPending} disabled={photos.uploading > 0}>
          Send to our team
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
    meta: { inlineError: true },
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
    meta: { inlineError: true },
    mutationFn: () => api<Ticket>(`/support/tickets/${id}/close`, { method: 'POST' }),
    onSuccess: (t) => {
      client.setQueryData(['my-ticket', id], t);
      void client.invalidateQueries({ queryKey: ['my-tickets'] });
    },
  });
  const t = ticket.data;
  if (!t)
    return (
      <div className="border-t border-border p-4">
        <ListRowsSkeleton rows={2} />
      </div>
    );
  return (
    <div className="space-y-3 border-t border-border p-4">
      <ol className="space-y-2">
        {t.messages.map((m) => (
          <li
            key={m.id}
            className={clsx(
              'max-w-[85%] animate-fade-in rounded-[20px] px-4 py-2.5 text-body-m',
              m.fromStaff ? 'rounded-bl-md bg-surface-2' : 'ml-auto rounded-br-md bg-chat-own text-white',
            )}
          >
            <p className="mb-0.5 text-label opacity-70">
              {m.fromStaff ? 'Pikzu Support' : 'You'} · {when(m.createdAt)}
            </p>
            <p className="whitespace-pre-wrap">{m.body}</p>
            {!!m.attachments?.length && (
              <div className="mt-2 flex flex-wrap gap-2">
                {m.attachments.map((url) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer noopener">
                    <Img
                      src={url}
                      alt="Attached photo"
                      width={96}
                      height={96}
                      className="size-24 rounded-photo object-cover"
                    />
                  </a>
                ))}
              </div>
            )}
          </li>
        ))}
      </ol>
      {t.status !== 'closed' ? (
        <form
          className="space-y-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (body.trim().length >= 2) reply.mutate();
          }}
        >
          <TextArea
            label="Reply"
            value={body}
            onChange={(e) => setBody(e.target.value.slice(0, 4000))}
            rows={3}
            placeholder="Write a reply"
          />
          <AttachPhotos photos={photos} />
          {(reply.isError || close.isError) && (
            <Alert tone="error">{errorMessage(reply.error ?? close.error)}</Alert>
          )}
          <div className="flex flex-wrap gap-2">
            <Button
              type="submit"
              loading={reply.isPending}
              disabled={photos.uploading > 0 || body.trim().length < 2}
            >
              Send reply
            </Button>
            <Button type="button" variant="tonal" loading={close.isPending} onClick={() => close.mutate()}>
              Close ticket
            </Button>
          </div>
        </form>
      ) : (
        <p className="text-body-m text-muted">This ticket is closed. Open a new one if you need more help.</p>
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
