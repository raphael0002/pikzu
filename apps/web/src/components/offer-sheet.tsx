'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { Check, Plus } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useSignInRedirect } from '@/lib/hooks';
import { askPushAfter } from '@/lib/push';
import { MAX_BUNDLE, offerProblem, offerRange, offerSuggestions } from '@/lib/offer';
import type { ListingCard, Shop } from '@/lib/types';
import { priceNow } from '@/lib/price';
import { Button, Chip, Field, Img, Sheet, useToast } from './ui';

/**
 * Make an offer (§6.11): bundle up to 4 more active items from the same shop, amount between
 * 30 % of asking and asking − Rs 1, 10/15/20 %-off chips, "Offers last 24 hours". Sends the
 * offer into the chat about this listing and opens it.
 */
export function OfferSheet({
  open,
  onClose,
  listing,
}: {
  open: boolean;
  onClose(): void;
  listing: ListingCard;
}) {
  const router = useRouter();
  const toast = useToast();
  const signIn = useSignInRedirect();
  const [bundle, setBundle] = useState<string[]>([]);
  const [rupees, setRupees] = useState('');
  const [touched, setTouched] = useState(false);

  const shop = useQuery({
    queryKey: ['shop', listing.seller.handle],
    queryFn: () => api<Shop>(`/shops/${listing.seller.handle}`),
    enabled: open,
    staleTime: 60_000,
  });
  const others = (shop.data?.listings ?? [])
    .filter((l) => l.id !== listing.id && l.status === 'active')
    .slice(0, 8);
  const picked = others.filter((l) => bundle.includes(l.id));
  const asking = priceNow(listing) + picked.reduce((s, l) => s + priceNow(l), 0);
  const amount = rupees ? Math.round(Number(rupees) * 100) : null;
  const problem = offerProblem(amount, asking);
  const [min, max] = offerRange(asking);

  const send = useMutation({
    mutationFn: async () => {
      const { id } = await api<{ id: string }>('/conversations', {
        method: 'POST',
        json: { listingId: listing.id },
      });
      await api(`/conversations/${id}/offers`, {
        method: 'POST',
        json: { listingIds: [listing.id, ...bundle], amountPaisa: amount },
      });
      return id;
    },
    onSuccess: (id) => {
      toast({ message: 'Offer sent · it lasts 24 hours', tone: 'success' });
      askPushAfter('offer');
      onClose();
      router.push(`/inbox/${id}`);
    },
    onError: (e) => {
      if (!signIn(e)) toast({ message: errorMessage(e), tone: 'error' });
    },
  });

  return (
    <Sheet
      open={open}
      onClose={onClose}
      title="Make an offer"
      description="The seller can accept, decline or counter. Offers last 24 hours; you pay only if you buy."
      footer={
        <Button
          className="w-full"
          size="lg"
          disabled={problem !== null}
          loading={send.isPending}
          onClick={() => send.mutate()}
        >
          {amount && !problem ? `Send offer · ${formatNpr(amount)}` : 'Send offer'}
        </Button>
      }
    >
      <div className="space-y-5">
        {others.length > 0 && (
          <section className="space-y-2">
            <h3 className="text-title-s">Bundle more from @{listing.seller.handle}</h3>
            <ul className="scrollbar-none -mx-5 flex gap-2.5 overflow-x-auto px-5 sm:-mx-6 sm:px-6">
              {others.map((l) => {
                const on = bundle.includes(l.id);
                const full = !on && bundle.length >= MAX_BUNDLE - 1;
                return (
                  <li key={l.id} className="w-24 shrink-0">
                    <button
                      type="button"
                      aria-pressed={on}
                      disabled={full}
                      onClick={() => setBundle((b) => (on ? b.filter((x) => x !== l.id) : [...b, l.id]))}
                      className="press block w-full text-left disabled:opacity-40"
                    >
                      <span
                        className={clsx(
                          'relative block aspect-[4/5] overflow-hidden rounded-photo bg-surface-2 ring-2 transition-shadow',
                          on ? 'ring-accent' : 'ring-transparent',
                        )}
                      >
                        <Img
                          src={l.cover ?? l.media?.poster}
                          alt=""
                          fill
                          sizes="96px"
                          className="object-cover"
                        />
                        <span
                          className={clsx(
                            'absolute right-1.5 top-1.5 flex size-6 items-center justify-center rounded-full',
                            on ? 'bg-accent text-accent-ink' : 'glass',
                          )}
                        >
                          {on ? <Check size={14} aria-hidden /> : <Plus size={14} aria-hidden />}
                        </span>
                      </span>
                      <span className="mt-1 block truncate text-body-s">{l.title}</span>
                      <span className="block text-label tabular-nums">{formatNpr(priceNow(l))}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </section>
        )}

        <div className="flex items-center justify-between rounded-photo bg-surface-2 px-4 py-3">
          <span className="text-body-m">
            {picked.length ? `Asking for ${picked.length + 1} items` : 'Asking'}
          </span>
          <span className="text-title-m tabular-nums">{formatNpr(asking)}</span>
        </div>

        <Field
          label="Your offer"
          prefix="Rs"
          inputMode="numeric"
          autoFocus
          value={rupees}
          onChange={(e) => {
            setRupees(e.target.value.replace(/[^\d]/g, '').slice(0, 9));
            setTouched(true);
          }}
          error={touched && rupees && problem ? problem : undefined}
          hint={`Between ${formatNpr(min)} and ${formatNpr(max)}`}
        />

        <div className="flex flex-wrap gap-2">
          {offerSuggestions(asking).map((s) => (
            <Chip
              key={s.pct}
              selected={amount === s.paisa}
              onClick={() => {
                setRupees(String(s.paisa / 100));
                setTouched(true);
              }}
            >
              {s.pct}% off · <span className="tabular-nums">{formatNpr(s.paisa)}</span>
            </Chip>
          ))}
        </div>
      </div>
    </Sheet>
  );
}
