'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  Camera,
  Crown,
  Eye,
  MapPin,
  MessageCircle,
  MoreVertical,
  Package,
  Pencil,
  Radio,
  Rocket,
  Share2,
  ShieldCheck,
  Store,
  Trash2,
  Users,
  type LucideIcon,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { api, errorMessage } from '@/lib/api';
import { useFollow, useMe, useStartChat } from '@/lib/hooks';
import { cropImage } from '@/lib/image-crop';
import { compactCount } from '@/lib/price';
import type { ListingCard, Shop } from '@/lib/types';
import { uploadImage } from '@/lib/upload';
import { Masonry } from '../masonry';
import { VerifiedBadge } from '../trust';
import {
  Avatar,
  Button,
  ButtonLink,
  Confirm,
  EmptyState,
  MenuItem,
  Popover,
  SegmentedTabs,
  ShareSheet,
  useToast,
} from '../ui';

type ShopTab = 'listings' | 'sold' | 'about';

/**
 * Shop /@handle (§6.7, Depop style): prism cover, cookie avatar with prism ring, stats,
 * Follow / Message / Share for visitors, Edit shop / Change logo for the owner, then
 * Listings · Sold · About. Owners get Edit · Boost · Delete on every tile.
 */
export function ShopView({ initial }: { initial: Shop }) {
  const qc = useQueryClient();
  const toast = useToast();
  const me = useMe();
  const shopQ = useQuery({
    queryKey: ['shop', initial.handle],
    queryFn: () => api<Shop>(`/shops/${initial.handle}`),
    initialData: initial,
    staleTime: 30_000,
  });
  const shop = shopQ.data;
  const follow = useFollow(shop.handle, shop.following);
  const chat = useStartChat();
  const [tab, setTab] = useState<ShopTab>('listings');
  const [share, setShare] = useState(false);
  const [bioOpen, setBioOpen] = useState(false);
  const [del, setDel] = useState<ListingCard | null>(null);
  const logo = useRef<HTMLInputElement>(null);
  const isOwner = me.data?.seller?.handle === shop.handle;

  const live = shop.listings.filter((l) => l.status !== 'sold');
  const sold = shop.listings.filter((l) => l.status === 'sold');
  const firstActive = shop.listings.find((l) => l.status === 'active');
  const followers = Math.max(
    0,
    shop.followers + (follow.following === shop.following ? 0 : follow.following ? 1 : -1),
  );
  const deliveryFrom = shop.listings[0]?.deliveryFromPaisa;

  const changeLogo = useMutation({
    mutationFn: async (file: File) => {
      const square = await cropImage(file, 1, 512, 'logo.webp');
      const url = await uploadImage(square, 'shop');
      await api('/sellers/me', { method: 'PATCH', json: { avatarUrl: url } });
    },
    onSuccess: () => {
      toast({ message: 'Logo updated', tone: 'success' });
      void qc.invalidateQueries({ queryKey: ['shop', shop.handle] });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });
  const remove = useMutation({
    mutationFn: (id: string) => api(`/listings/${id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({ message: 'Moved to Archived for 30 days', tone: 'success' });
      setDel(null);
      void qc.invalidateQueries({ queryKey: ['shop', shop.handle] });
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  const stats: [string, number, LucideIcon][] = [
    ['Followers', followers, Users],
    ['Views', shop.views, Eye],
    ['Reach', shop.viewers, Radio],
    ['Sold', shop.completedOrders, Package],
    ['Listed', live.length, Store],
  ];

  return (
    <div className="pb-12">
      {/* Cover with prism glow. */}
      <div className="relative h-40 overflow-hidden sm:h-52 lg:h-60">
        <div className="prism absolute inset-0" />
        {shop.listings[0]?.cover && (
          <div
            aria-hidden
            className="absolute inset-0 scale-110 bg-cover bg-center opacity-35 mix-blend-multiply blur-2xl"
            style={{ backgroundImage: `url(${shop.listings[0].cover})` }}
          />
        )}
        <span
          className="cookie absolute -right-16 -top-16 size-72 animate-spin-slow bg-white/25"
          aria-hidden
        />
        <span className="clover absolute -bottom-24 left-1/3 size-56 bg-white/15" aria-hidden />
      </div>

      <div className="w-full px-4 sm:px-6">
        <header className="relative -mt-14 flex flex-col gap-4 sm:-mt-16 lg:flex-row lg:items-end lg:justify-between">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:gap-5">
            <div className="relative w-fit animate-scale-in">
              <Avatar name={shop.displayName} src={shop.avatarUrl} size={112} ring />
              {isOwner && (
                <>
                  <button
                    type="button"
                    onClick={() => logo.current?.click()}
                    disabled={changeLogo.isPending}
                    aria-label="Change logo"
                    className="press absolute bottom-1 right-1 flex size-10 items-center justify-center rounded-full bg-accent text-accent-ink shadow-e2"
                  >
                    <Camera size={18} aria-hidden />
                  </button>
                  <input
                    ref={logo}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) changeLogo.mutate(f);
                      e.target.value = '';
                    }}
                  />
                </>
              )}
            </div>
            <div className="min-w-0 animate-rise-in space-y-1 pb-1">
              <h1 className="flex items-center gap-2 text-headline-l">
                <span className="truncate">{shop.displayName}</span>
                {shop.verified && <VerifiedBadge size={22} />}
              </h1>
              <p className="flex flex-wrap items-center gap-x-2 text-body-m text-muted">
                <span>@{shop.handle}</span>
                {shop.city && (
                  <span className="inline-flex items-center gap-1">
                    · <MapPin size={14} aria-hidden /> {shop.city}
                  </span>
                )}
                {shop.isPro && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-accent px-2 text-label text-accent-ink">
                    <Crown size={12} aria-hidden /> Pro
                  </span>
                )}
                <span className="inline-flex items-center gap-1 text-protected">
                  · <ShieldCheck size={14} aria-hidden /> Buyer Protection
                </span>
              </p>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            {isOwner ? (
              <>
                <ButtonLink href="/seller" variant="primary" icon={<Pencil size={17} aria-hidden />}>
                  Edit shop
                </ButtonLink>
                <Button
                  variant="tonal"
                  icon={<Camera size={17} aria-hidden />}
                  loading={changeLogo.isPending}
                  onClick={() => logo.current?.click()}
                >
                  Change logo
                </Button>
              </>
            ) : (
              <>
                <Button
                  variant={follow.following ? 'tonal' : 'marigold'}
                  aria-pressed={follow.following}
                  onClick={() => void follow.toggle()}
                  className="min-w-32"
                >
                  {follow.following ? 'Following' : 'Follow'}
                </Button>
                <Button
                  variant="tonal"
                  icon={<MessageCircle size={17} aria-hidden />}
                  disabled={!firstActive}
                  loading={chat.isPending}
                  onClick={() => firstActive && chat.mutate(firstActive.id)}
                >
                  Message
                </Button>
              </>
            )}
            <Button variant="tonal" icon={<Share2 size={17} aria-hidden />} onClick={() => setShare(true)}>
              Share
            </Button>
          </div>
        </header>

        {shop.bio && (
          <div className="mt-4 max-w-2xl">
            <p className={clsx('whitespace-pre-line text-body-l', !bioOpen && 'line-clamp-2')}>{shop.bio}</p>
            {shop.bio.length > 120 && (
              <button
                type="button"
                onClick={() => setBioOpen((o) => !o)}
                className="text-title-s text-secondary hover:underline"
              >
                {bioOpen ? 'Show less' : 'Read more'}
              </button>
            )}
          </div>
        )}

        {/* Stats: a bento strip. */}
        <dl className="stagger mt-6 grid grid-cols-3 gap-2.5 sm:grid-cols-5">
          {stats.map(([label, value, Icon], i) => (
            <div
              key={label}
              className={clsx('rounded-card bg-surface p-3.5 shadow-e1', i >= 3 && 'hidden sm:block')}
              style={{ ['--i' as string]: i }}
            >
              <dt className="flex items-center gap-1.5 text-label uppercase text-muted">
                <Icon size={13} aria-hidden /> {label}
              </dt>
              <dd className="text-headline-s tabular-nums">{compactCount(value)}</dd>
            </div>
          ))}
        </dl>

        <div className="mt-8 space-y-5">
          <SegmentedTabs<ShopTab>
            label="Shop sections"
            value={tab}
            onChange={setTab}
            items={[
              { value: 'listings', label: 'Listings', count: live.length },
              { value: 'sold', label: 'Sold', count: sold.length },
              { value: 'about', label: 'About' },
            ]}
          />
          <div key={tab} className="animate-fade-in">
            {tab === 'about' ? (
              <About shop={shop} deliveryFrom={deliveryFrom} />
            ) : (tab === 'listings' ? live : sold).length ? (
              <Masonry
                items={tab === 'listings' ? live : sold}
                end={null}
                footer={
                  isOwner ? (item) => <OwnerMenu item={item} onDelete={() => setDel(item)} /> : undefined
                }
              />
            ) : (
              <EmptyState
                compact
                title={tab === 'listings' ? 'Nothing listed right now' : 'No sales yet'}
                body={
                  isOwner
                    ? 'Film an item and list it in minutes.'
                    : tab === 'listings'
                      ? 'Follow the shop to see new drops first.'
                      : 'Sold items show up here.'
                }
                action={isOwner ? <ButtonLink href="/sell">Sell an item</ButtonLink> : undefined}
              />
            )}
          </div>
        </div>
      </div>

      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        content={{
          title: shop.displayName,
          subtitle: `@${shop.handle} · ${live.length} items`,
          path: `/@${shop.handle}`,
          image: shop.avatarUrl ?? shop.listings[0]?.cover,
        }}
      />
      <Confirm
        open={del !== null}
        onClose={() => setDel(null)}
        onConfirm={() => del && remove.mutate(del.id)}
        loading={remove.isPending}
        danger
        title="Delete this listing?"
        body="It moves to Archived for 30 days. You can restore it from the Seller hub until then."
        confirmLabel="Delete"
      />
    </div>
  );
}

function OwnerMenu({ item, onDelete }: { item: ListingCard; onDelete(): void }) {
  return (
    <div className="absolute left-2 top-2">
      <Popover
        label="Listing options"
        align="start"
        trigger={({ toggle, open: _open, ...aria }) => (
          <button
            type="button"
            onClick={toggle}
            {...aria}
            aria-label={`Options for ${item.title}`}
            className="glass press flex size-9 items-center justify-center rounded-full"
          >
            <MoreVertical size={17} aria-hidden />
          </button>
        )}
      >
        {(close) => (
          <>
            <MenuItem href={`/listings/${item.id}/edit`} icon={<Pencil />} onClick={close}>
              Edit
            </MenuItem>
            {item.status === 'active' && (
              <MenuItem
                href={`/seller/promotions?tab=ads&boost=${item.id}`}
                icon={<Rocket />}
                onClick={close}
              >
                Boost 24h
              </MenuItem>
            )}
            <MenuItem
              icon={<Trash2 />}
              danger
              onClick={() => {
                close();
                onDelete();
              }}
            >
              Delete
            </MenuItem>
          </>
        )}
      </Popover>
    </div>
  );
}

function About({ shop, deliveryFrom }: { shop: Shop; deliveryFrom?: number }) {
  const rows: [string, string][] = [
    ['Seller type', shop.type === 'shop' ? 'Registered shop' : 'Individual seller'],
    ['Location', shop.city ?? 'Nepal'],
    ['Completed sales', String(shop.completedOrders)],
    ['Verified', shop.verified ? 'Yes, ID checked by Pikzu' : 'Not yet'],
  ];
  if (shop.type === 'shop') {
    if (shop.ecomListingNo) rows.push(['E-commerce listing no.', shop.ecomListingNo]);
    if (shop.panVat) rows.push(['PAN / VAT', shop.panVat]);
  }
  return (
    <div className="grid gap-4 lg:grid-cols-2">
      <dl className="divide-y divide-border rounded-card bg-surface px-5 shadow-e1">
        {rows.map(([k, v]) => (
          <div key={k} className="flex justify-between gap-4 py-3.5">
            <dt className="text-body-m text-muted">{k}</dt>
            <dd className="text-right text-title-s">{v}</dd>
          </div>
        ))}
      </dl>
      <div className="space-y-3 rounded-card bg-surface p-5 shadow-e1">
        <h2 className="text-title-l">How buying here works</h2>
        <ul className="space-y-2.5 text-body-m text-muted">
          <li className="flex gap-2">
            <ShieldCheck size={18} className="mt-0.5 shrink-0 text-protected" aria-hidden />
            Every order is covered by Pikzu Buyer Protection: money is held until you confirm the item.
          </li>
          <li className="flex gap-2">
            <Package size={18} className="mt-0.5 shrink-0" aria-hidden />
            Tracked delivery across Nepal{deliveryFrom ? `, from ${formatNpr(deliveryFrom)}` : ''}.
          </li>
          <li className="flex gap-2">
            <MessageCircle size={18} className="mt-0.5 shrink-0" aria-hidden />
            Ask and make offers in Pikzu chat. Phone numbers and links are hidden for your safety.
          </li>
        </ul>
      </div>
    </div>
  );
}
