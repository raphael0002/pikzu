'use client';

import { useAppConfig } from '@/lib/config';
import { formatNpr } from '@pikzu/contracts';
import { useQuery } from '@tanstack/react-query';
import { Copy, MessageCircle, ShieldCheck, Tag } from 'lucide-react';
import Link from 'next/link';
import { useState } from 'react';
import { api } from '@/lib/api';
import { listingHref } from '@/lib/categories';
import { useFollow } from '@/lib/hooks';
import { priceNow } from '@/lib/price';
import type { ListingCard, Shop } from '@/lib/types';
import { DealTimer, Price } from '../price';
import { PriceBreakdown, ProtectedChip, SponsoredChip, StatusBadge, TrustBadge } from '../trust';
import { Avatar, Button, ButtonLink, Img, SegmentedTabs, Skeleton, useToast } from '../ui';

type PanelTab = 'details' | 'shop' | 'similar';

/** Specs as label → value pairs, human words only. */
export function specEntries(specs: Record<string, unknown>) {
  return Object.entries(specs)
    .filter(([, v]) => typeof v === 'string' || typeof v === 'number' || typeof v === 'boolean')
    .map(([k, v]) => [
      k
        .replace(/([A-Z])/g, ' $1')
        .replace(/_/g, ' ')
        .replace(/^./, (c) => c.toUpperCase()),
      typeof v === 'boolean' ? (v ? 'Yes' : 'No') : String(v).replace(/_/g, ' '),
    ]) as [string, string][];
}

/**
 * Desktop product panel beside the stage (Boontar layout, §6.1). Crossfades with the active
 * clip; prices always use priceNow().
 */
export function ProductPanel({
  item,
  onOffer,
  onAsk,
  asking,
}: {
  item: ListingCard;
  onOffer(): void;
  onAsk(): void;
  asking: boolean;
}) {
  const [tab, setTab] = useState<PanelTab>('details');
  const follow = useFollow(item.seller.handle, item.seller.following ?? false);
  const toast = useToast();
  const cfg = useAppConfig();
  const buyable = item.status === 'active' || Boolean(item.pendingOrderId);
  const specs = specEntries(item.specs);

  return (
    <aside
      aria-label="Item details"
      className="hidden h-[calc(100dvh-64px)] flex-col overflow-y-auto border-l border-border bg-bg lg:flex"
    >
      <div key={item.id} className="animate-fade-in space-y-4 p-5">
        <div className="flex items-center gap-2">
          {item.sponsored && <SponsoredChip />}
          <StatusBadge status={item.status} />
          <span className="text-body-s text-muted">{item.city ?? 'Nepal'}</span>
        </div>
        <Link href={listingHref(item)} className="block text-headline-s hover:underline">
          {item.title}
        </Link>

        <section className="space-y-4 rounded-card bg-surface p-5">
          <div className="flex items-start justify-between gap-2">
            <div className="space-y-1">
              <Price listing={item} size="lg" />
              <DealTimer endsAt={item.saleEndsAt} />
            </div>
            <ProtectedChip />
          </div>
          <PriceBreakdown
            itemPaisa={priceNow(item)}
            protectionFeePaisa={item.protectionFeePaisa}
            deliveryPaisa={item.deliveryFromPaisa}
          />
          <ButtonLink
            href={`/checkout/${item.id}`}
            size="lg"
            className="w-full"
            aria-disabled={!buyable}
            tabIndex={buyable ? undefined : -1}
          >
            {item.pendingOrderId
              ? 'Finish checkout'
              : buyable
                ? `Buy · ${formatNpr(item.totalFromPaisa)}`
                : item.status === 'reserved'
                  ? 'Reserved'
                  : 'Sold'}
          </ButtonLink>
          <div className="flex gap-2">
            {item.negotiable && buyable && cfg.offers && (
              <Button
                variant="tonal"
                className="flex-1"
                icon={<Tag size={18} aria-hidden />}
                onClick={onOffer}
              >
                Make offer
              </Button>
            )}
            <Button
              variant="tonal"
              className="flex-1"
              loading={asking}
              icon={<MessageCircle size={18} aria-hidden />}
              onClick={onAsk}
              disabled={item.seller.mine}
            >
              Ask
            </Button>
          </div>
          <p className="flex items-start gap-2 text-body-s text-muted">
            <ShieldCheck size={16} className="mt-0.5 shrink-0 text-protected" aria-hidden />
            Held by Pikzu until you confirm the item is as shown.
          </p>
        </section>

        {!!item.offers?.length && (
          <div className="flex flex-wrap gap-2">
            {item.offers.map((o) => (
              <button
                key={o.code}
                type="button"
                onClick={() => {
                  void navigator.clipboard.writeText(o.code);
                  toast({ message: `${o.code} copied · use it at checkout`, tone: 'success' });
                }}
                className="press inline-flex h-10 items-center gap-2 rounded-full border border-dashed border-accent/70 px-3.5 text-body-s"
              >
                <Copy size={14} aria-hidden />
                <b className="tracking-wide">{o.code}</b>
                <span className="text-muted">{o.label}</span>
              </button>
            ))}
          </div>
        )}

        <section className="flex items-center gap-3 rounded-card bg-surface p-4">
          <Link href={`/@${item.seller.handle}`} className="press">
            <Avatar name={item.seller.displayName} src={item.seller.avatarUrl} size={48} ring />
          </Link>
          <div className="min-w-0 flex-1">
            <Link href={`/@${item.seller.handle}`} className="block truncate text-title-m hover:underline">
              {item.seller.displayName}
            </Link>
            <TrustBadge badge={item.seller.badge} verified={item.seller.verified} isPro={item.seller.isPro} />
          </div>
          {!item.seller.mine && (
            <Button
              size="sm"
              variant={follow.following ? 'tonal' : 'primary'}
              onClick={() => void follow.toggle()}
              aria-pressed={follow.following}
            >
              {follow.following ? 'Following' : 'Follow'}
            </Button>
          )}
        </section>

        <SegmentedTabs<PanelTab>
          label="More about this item"
          stretch
          value={tab}
          onChange={setTab}
          items={[
            { value: 'details', label: 'Details' },
            { value: 'shop', label: 'Shop' },
            { value: 'similar', label: 'Similar' },
          ]}
        />
        <div key={tab} className="animate-fade-in">
          {tab === 'details' ? (
            specs.length || item.description ? (
              <div className="space-y-3">
                {specs.length > 0 && (
                  <dl className="grid grid-cols-2 gap-2">
                    {specs.map(([k, v]) => (
                      <div key={k} className="rounded-photo bg-surface p-3">
                        <dt className="text-body-s text-muted">{k}</dt>
                        <dd className="text-title-s capitalize">{v}</dd>
                      </div>
                    ))}
                  </dl>
                )}
                {item.description && (
                  <p className="whitespace-pre-line text-body-m text-muted">{item.description}</p>
                )}
              </div>
            ) : (
              <p className="text-body-m text-muted">No extra details for this item.</p>
            )
          ) : (
            <MiniGrid
              queryKey={tab === 'shop' ? ['shop', item.seller.handle] : ['similar', item.id]}
              fetcher={
                tab === 'shop'
                  ? () => api<Shop>(`/shops/${item.seller.handle}`).then((s) => s.listings)
                  : () => api<{ items: ListingCard[] }>(`/listings/${item.id}/similar`).then((r) => r.items)
              }
              exclude={item.id}
              empty={tab === 'shop' ? 'Nothing else listed by this shop yet.' : 'No similar items yet.'}
            />
          )}
        </div>
      </div>
    </aside>
  );
}

function MiniGrid({
  queryKey,
  fetcher,
  exclude,
  empty,
}: {
  queryKey: string[];
  fetcher: () => Promise<ListingCard[]>;
  exclude: string;
  empty: string;
}) {
  const q = useQuery({
    queryKey: [...queryKey, 'mini'],
    queryFn: fetcher,
    staleTime: 60_000,
  });
  if (q.isPending)
    return (
      <div className="grid grid-cols-3 gap-2">
        {Array.from({ length: 6 }, (_, i) => (
          <Skeleton key={i} className="aspect-[4/5] rounded-photo" />
        ))}
      </div>
    );
  const items = (q.data ?? []).filter((l) => l.id !== exclude).slice(0, 6);
  if (!items.length) return <p className="text-body-m text-muted">{empty}</p>;
  return (
    <ul className="stagger grid grid-cols-3 gap-2">
      {items.map((l, i) => (
        <li key={l.id} style={{ ['--i' as string]: i }}>
          <Link href={listingHref(l)} className="press group block">
            <span className="relative block aspect-[4/5] overflow-hidden rounded-photo bg-surface-2">
              <Img
                src={l.cover ?? l.media?.poster}
                alt=""
                fill
                sizes="130px"
                className="object-cover transition-transform duration-500 group-hover:scale-105"
              />
            </span>
            <span className="mt-1 block truncate text-body-s">{l.title}</span>
            <span className="block text-label tabular-nums">{formatNpr(priceNow(l))}</span>
          </Link>
        </li>
      ))}
    </ul>
  );
}
