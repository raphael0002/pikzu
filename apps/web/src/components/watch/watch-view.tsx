'use client';

import { useAppConfig } from '@/lib/config';
import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import {
  ArrowLeft,
  Copy,
  Expand,
  MapPin,
  MessageCircle,
  Navigation,
  PackageCheck,
  Pencil,
  Share2,
  ShieldCheck,
  Store,
  Tag,
  Trash2,
  Video,
  Volume2,
  VolumeX,
  X,
} from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ViewTransition, useEffect, useRef, useState } from 'react';
import { usePlayback } from '@/app/providers';
import { api, errorMessage } from '@/lib/api';
import { listingHref } from '@/lib/categories';
import { useFollow, useStartChat } from '@/lib/hooks';
import { priceNow } from '@/lib/price';
import { rememberViewed } from '@/lib/recently-viewed';
import type { ListingCard, Shop } from '@/lib/types';
import { ClipPlayer, PhotoPager } from '../clip-player';
import { specEntries } from '../feed/product-panel';
import { Masonry } from '../masonry';
import { OfferSheet } from '../offer-sheet';
import { Rail } from '../rail';
import { PriceCard, StatusBadge, TrustBadge } from '../trust';
import {
  Avatar,
  Button,
  ButtonLink,
  Confirm,
  GridSkeleton,
  IconButton,
  SaveButton,
  SectionHeader,
  ShareSheet,
  Skeleton,
  useToast,
} from '../ui';
import { PhotoViewer } from './photo-viewer';

const PickupMap = dynamic(() => import('../map/pickup-map'), {
  ssr: false,
  loading: () => <Skeleton className="h-full w-full rounded-none" />,
});

function distanceKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const r = (d: number) => (d * Math.PI) / 180;
  const h =
    Math.sin(r(b.lat - a.lat) / 2) ** 2 +
    Math.cos(r(a.lat)) * Math.cos(r(b.lat)) * Math.sin(r(b.lng - a.lng) / 2) ** 2;
  return 2 * 6371 * Math.asin(Math.sqrt(h));
}

/**
 * The watch page (§6.2, Boontar + Depop). Desktop: sticky dark video stage on the left,
 * sticky purchase column on the right, details below the fold. Phone: 4:5 hero with a glass
 * bar that turns solid, the body as a sheet over it, and a sticky Ask · Offer · Buy bar.
 * `variant="modal"` renders the same content inside the intercepted overlay.
 */
export function WatchView({
  listing,
  variant = 'page',
  onClose,
}: {
  listing: ListingCard;
  variant?: 'page' | 'modal';
  onClose?: () => void;
}) {
  const router = useRouter();
  const toast = useToast();
  const chat = useStartChat();
  const { muted, setMuted } = usePlayback();
  const [paused, setPaused] = useState(false);
  const [full, setFull] = useState(false);
  const [viewer, setViewer] = useState<number | null>(null);
  const [offer, setOffer] = useState(false);
  const [share, setShare] = useState(false);
  const [del, setDel] = useState(false);
  const [solid, setSolid] = useState(false);
  const hero = useRef<HTMLDivElement>(null);
  const mine = listing.seller.mine ?? false;
  const cfg = useAppConfig();
  const buyable = listing.status === 'active' || Boolean(listing.pendingOrderId);
  const photos = listing.images ?? [];
  const modal = variant === 'modal';

  useEffect(() => rememberViewed(listing), [listing]);
  // Glass top bar turns solid once the hero scrolls away (phone).
  useEffect(() => {
    const el = hero.current;
    if (!el || modal) return;
    const io = new IntersectionObserver(([e]) => setSolid(!e!.isIntersecting), {
      rootMargin: '-64px 0px 0px 0px',
    });
    io.observe(el);
    return () => io.disconnect();
  }, [modal]);

  const remove = useMutation({
    mutationFn: () => api(`/listings/${listing.id}`, { method: 'DELETE' }),
    onSuccess: () => {
      toast({ message: 'Moved to Archived for 30 days', tone: 'success' });
      router.push('/seller/archived');
    },
    onError: (e) => toast({ message: errorMessage(e), tone: 'error' }),
  });

  const recordView = (ms: number, done: boolean) => {
    if (ms < 1500) return;
    void api(`/listings/${listing.id}/views`, {
      method: 'POST',
      json: { watchedMs: Math.min(ms, 600_000), completed: done },
    }).catch(() => undefined);
  };

  const stage = (
    <div className="force-dark relative h-full w-full overflow-hidden bg-black">
      {listing.media ? (
        <ClipPlayer
          listing={listing}
          mode={full ? 'poster' : 'play'}
          paused={paused}
          onPausedChange={setPaused}
          onWatched={recordView}
          seekOffset="bottom"
        />
      ) : photos.length ? (
        <PhotoPager images={photos} title={listing.title} onOpen={setViewer} />
      ) : null}
      {listing.media && (
        <div className="absolute bottom-9 right-3 z-10 flex gap-2 lg:bottom-3">
          <IconButton
            label={muted ? 'Turn sound on' : 'Mute'}
            variant="glass"
            onClick={() => setMuted(!muted)}
          >
            {muted ? <VolumeX size={19} aria-hidden /> : <Volume2 size={19} aria-hidden />}
          </IconButton>
          <IconButton label="Full screen" variant="glass" onClick={() => setFull(true)}>
            <Expand size={18} aria-hidden />
          </IconButton>
        </div>
      )}
    </div>
  );

  const actions = mine ? (
    <div className="flex gap-2">
      <ButtonLink
        href={`/listings/${listing.id}/edit`}
        variant="primary"
        className="flex-1"
        icon={<Pencil size={17} aria-hidden />}
      >
        Edit
      </ButtonLink>
      <Button
        variant="danger"
        className="flex-1"
        icon={<Trash2 size={17} aria-hidden />}
        onClick={() => setDel(true)}
      >
        Delete
      </Button>
    </div>
  ) : (
    <div className="space-y-2">
      <ButtonLink
        href={`/checkout/${listing.id}`}
        size="lg"
        className="w-full"
        aria-disabled={!buyable}
        tabIndex={buyable ? undefined : -1}
      >
        {listing.pendingOrderId
          ? 'Finish checkout'
          : buyable
            ? `Buy · ${formatNpr(listing.totalFromPaisa)}`
            : listing.status === 'reserved'
              ? 'Reserved'
              : 'Sold'}
      </ButtonLink>
      <div className="flex gap-2">
        {listing.negotiable && buyable && cfg.offers && (
          <Button
            variant="tonal"
            className="flex-1"
            icon={<Tag size={17} aria-hidden />}
            onClick={() => setOffer(true)}
          >
            Make offer
          </Button>
        )}
        <Button
          variant="tonal"
          className="flex-1"
          loading={chat.isPending}
          icon={<MessageCircle size={17} aria-hidden />}
          onClick={() => chat.mutate(listing.id)}
        >
          Ask
        </Button>
        <SaveButton listingId={listing.id} saved={listing.saved} count={listing.saveCount} variant="button" />
        <IconButton label="Share" variant="tonal" onClick={() => setShare(true)}>
          <Share2 size={19} aria-hidden />
        </IconButton>
      </div>
    </div>
  );

  return (
    <div className={clsx(!modal && 'pb-[calc(88px+env(safe-area-inset-bottom))] lg:pb-12')}>
      {/* Phone glass top bar. */}
      {!modal && (
        <div
          className={clsx(
            'fixed inset-x-0 top-0 z-20 flex items-center gap-2 px-2 pb-2 pt-[calc(8px+env(safe-area-inset-top))] transition-colors duration-200 lg:hidden',
            solid ? 'acrylic border-b border-border text-text' : 'text-white',
          )}
        >
          <IconButton
            label="Back"
            variant={solid ? 'plain' : 'glass'}
            onClick={() => (history.length > 1 ? router.back() : router.push('/'))}
          >
            <ArrowLeft size={20} aria-hidden />
          </IconButton>
          <p
            className={clsx(
              'min-w-0 flex-1 truncate text-title-s transition-opacity',
              solid ? 'opacity-100' : 'opacity-0',
            )}
          >
            {listing.title}
          </p>
          <IconButton label="Share" variant={solid ? 'plain' : 'glass'} onClick={() => setShare(true)}>
            <Share2 size={19} aria-hidden />
          </IconButton>
        </div>
      )}

      <div className={clsx('mx-auto w-full', modal ? 'lg:p-6' : 'max-w-[1440px] lg:px-6 lg:pt-6')}>
        <div
          className={clsx(
            'lg:grid lg:gap-8',
            modal ? 'lg:grid-cols-[minmax(0,1fr)_400px]' : 'lg:grid-cols-[minmax(0,1fr)_420px]',
          )}
        >
          {/* Stage: 4:5 hero on phones; sticky 9:16 stage on desktop. */}
          <div
            ref={hero}
            className={clsx(
              'relative aspect-[4/5] w-full lg:aspect-auto',
              modal ? 'lg:h-[78dvh]' : 'lg:sticky lg:top-[88px] lg:h-[calc(100dvh-112px)]',
            )}
          >
            <div className="force-dark flex h-full w-full items-center justify-center bg-black lg:rounded-card">
              <ViewTransition name={`listing-${listing.id}`}>
                <div className="h-full w-full lg:aspect-[9/16] lg:w-auto lg:overflow-hidden lg:rounded-card">
                  {stage}
                </div>
              </ViewTransition>
            </div>
            {modal && onClose && (
              <IconButton
                label="Close"
                variant="glass"
                className="absolute left-3 top-3 z-10"
                onClick={onClose}
              >
                <X size={20} aria-hidden />
              </IconButton>
            )}
          </div>

          {/* Purchase column (sheet over the hero on phones). */}
          <div
            className={clsx(
              'relative -mt-6 space-y-4 rounded-t-sheet bg-bg px-4 pt-5 sm:px-6 lg:mt-0 lg:rounded-none lg:bg-transparent lg:px-0 lg:pt-0',
              !modal && 'lg:sticky lg:top-[88px] lg:self-start',
            )}
          >
            <div className="space-y-2 animate-rise-in">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge status={listing.status} />
                {listing.media && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-surface-2 px-2.5 py-0.5 text-label">
                    <Video size={13} aria-hidden /> Real video · code {listing.proofCode}
                  </span>
                )}
              </div>
              <h1 className="text-headline-m">{listing.title}</h1>
            </div>
            <SellerRow listing={listing} />
            <PriceCard listing={listing} actions={actions} />
            {!!listing.offers?.length && (
              <div className="space-y-2">
                <p className="text-title-s">Offers</p>
                <div className="flex flex-wrap gap-2">
                  {listing.offers.map((o) => (
                    <button
                      key={o.code}
                      type="button"
                      onClick={() => {
                        void navigator.clipboard.writeText(o.code);
                        toast({ message: `${o.code} copied · use it at checkout`, tone: 'success' });
                      }}
                      className="press inline-flex h-10 items-center gap-2 rounded-full border border-dashed border-border-strong bg-surface px-3.5 text-body-s hover:border-accent"
                    >
                      <Copy size={14} aria-hidden />
                      <b className="tracking-wide">{o.code}</b>
                      <span className="text-muted">{o.label}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>

        <BelowFold listing={listing} />
      </div>

      {/* Phone sticky action bar. */}
      {!modal && !mine && (
        <div className="acrylic fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t border-border px-4 pb-[calc(10px+env(safe-area-inset-bottom))] pt-2.5 lg:hidden">
          <Button
            variant="tonal"
            className="flex-1"
            loading={chat.isPending}
            onClick={() => chat.mutate(listing.id)}
          >
            Ask
          </Button>
          {listing.negotiable && buyable && cfg.offers && (
            <Button variant="tonal" className="flex-1" onClick={() => setOffer(true)}>
              Offer
            </Button>
          )}
          <ButtonLink href={`/checkout/${listing.id}`} className="flex-[1.6]" aria-disabled={!buyable}>
            {listing.pendingOrderId
              ? 'Finish checkout'
              : buyable
                ? `Buy · ${formatNpr(priceNow(listing))}`
                : listing.status === 'reserved'
                  ? 'Reserved'
                  : 'Sold'}
          </ButtonLink>
        </div>
      )}

      {full && <FullscreenPlayer listing={listing} onClose={() => setFull(false)} />}
      {viewer !== null && (
        <PhotoViewer images={photos} title={listing.title} start={viewer} onClose={() => setViewer(null)} />
      )}
      <OfferSheet open={offer} onClose={() => setOffer(false)} listing={listing} />
      <ShareSheet
        open={share}
        onClose={() => setShare(false)}
        content={{
          title: listing.title,
          subtitle: `${formatNpr(priceNow(listing))} · @${listing.seller.handle}`,
          path: listingHref(listing),
          image: listing.cover ?? listing.media?.poster,
        }}
      />
      <Confirm
        open={del}
        onClose={() => setDel(false)}
        onConfirm={() => remove.mutate()}
        loading={remove.isPending}
        danger
        title="Delete this listing?"
        body="It moves to Archived for 30 days. You can restore it from the Seller hub until then."
        confirmLabel="Delete"
      />
    </div>
  );
}

function SellerRow({ listing }: { listing: ListingCard }) {
  const follow = useFollow(listing.seller.handle, listing.seller.following ?? false);
  return (
    <div className="flex items-center gap-3 rounded-card bg-surface p-3 shadow-e1">
      <Link href={`/@${listing.seller.handle}`} className="press">
        <Avatar name={listing.seller.displayName} src={listing.seller.avatarUrl} size={44} ring />
      </Link>
      <div className="min-w-0 flex-1">
        <Link href={`/@${listing.seller.handle}`} className="block truncate text-title-s hover:underline">
          @{listing.seller.handle}
        </Link>
        <span className="flex items-center gap-1.5">
          <TrustBadge
            badge={listing.seller.badge}
            verified={listing.seller.verified}
            isPro={listing.seller.isPro}
          />
          {listing.city && <span className="truncate text-body-s text-muted">· {listing.city}</span>}
        </span>
      </div>
      {!listing.seller.mine && (
        <Button
          size="sm"
          variant={follow.following ? 'tonal' : 'primary'}
          aria-pressed={follow.following}
          onClick={() => void follow.toggle()}
        >
          {follow.following ? 'Following' : 'Follow'}
        </Button>
      )}
      <span className="hidden sm:block">
        <ButtonLink
          href={`/@${listing.seller.handle}`}
          size="sm"
          variant="outline"
          icon={<Store size={16} aria-hidden />}
        >
          Shop
        </ButtonLink>
      </span>
    </div>
  );
}

function BelowFold({ listing }: { listing: ListingCard }) {
  const specs = specEntries(listing.specs);
  const [me, setMe] = useState<{ lat: number; lng: number } | null>(null);
  useEffect(() => {
    const saved = sessionStorage.getItem('pz:nearbyLocation');
    if (saved) setMe(JSON.parse(saved));
  }, []);
  const shop = useQuery({
    queryKey: ['shop', listing.seller.handle],
    queryFn: () => api<Shop>(`/shops/${listing.seller.handle}`),
    staleTime: 60_000,
  });
  const similar = useQuery({
    queryKey: ['similar', listing.id],
    queryFn: () => api<{ items: ListingCard[] }>(`/listings/${listing.id}/similar`),
    staleTime: 60_000,
  });
  const more = shop.data?.listings.filter((l) => l.id !== listing.id && l.status === 'active').slice(0, 12);
  const area = listing.area;

  return (
    <div className="mt-8 space-y-10 px-4 sm:px-6 lg:mt-12 lg:px-0">
      {(specs.length > 0 || listing.description) && (
        <section className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_minmax(0,1fr)]">
          {specs.length > 0 && (
            <div className="space-y-3">
              <SectionHeader title="Details" />
              <dl className="stagger grid grid-cols-2 gap-2.5 sm:grid-cols-3">
                {specs.map(([k, v], i) => (
                  <div
                    key={k}
                    className="rounded-photo bg-surface p-3.5 shadow-e1"
                    style={{ ['--i' as string]: i }}
                  >
                    <dt className="text-body-s text-muted">{k}</dt>
                    <dd className="text-title-s capitalize">{v}</dd>
                  </div>
                ))}
              </dl>
            </div>
          )}
          <div className="space-y-3">
            {listing.description && (
              <>
                <SectionHeader title="About this item" />
                <p className="measure whitespace-pre-line text-body-l text-muted">{listing.description}</p>
              </>
            )}
            {!!listing.hashtags?.length && (
              <div className="flex flex-wrap gap-2 pt-1">
                {listing.hashtags.map((t) => (
                  <Link
                    key={t}
                    href={`/tag/${encodeURIComponent(t)}`}
                    className="press inline-flex h-9 items-center rounded-full bg-surface-2 px-3.5 text-title-s hover:bg-surface-3"
                  >
                    #{t}
                  </Link>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      <section className="grid gap-4 lg:grid-cols-[minmax(0,1.1fr)_minmax(0,1fr)]">
        {area ? (
          <div className="overflow-hidden rounded-card bg-surface shadow-e1">
            <div className="relative h-56">
              <PickupMap lat={area.lat} lng={area.lng} />
            </div>
            <div className="flex flex-wrap items-center gap-3 p-4">
              <MapPin size={20} className="shrink-0 text-muted" aria-hidden />
              <div className="min-w-0 flex-1">
                <p className="text-title-s">
                  Pickup around {listing.city ?? 'the seller'}
                  {me && ` · ${Math.max(1, Math.round(distanceKm(me, area)))} km from you`}
                </p>
                <p className="text-body-s text-muted">The exact spot is shared only after you buy.</p>
              </div>
              <ButtonLink
                href={`https://www.google.com/maps/dir/?api=1&destination=${area.lat},${area.lng}`}
                target="_blank"
                rel="noopener noreferrer"
                variant="tonal"
                size="sm"
                icon={<Navigation size={16} aria-hidden />}
              >
                Directions
              </ButtonLink>
            </div>
          </div>
        ) : null}
        <div className={clsx('rounded-card bg-surface p-5 shadow-e1', !area && 'lg:col-span-2')}>
          <h2 className="text-title-l">How Pikzu protects you</h2>
          <ol className="mt-4 grid gap-4 sm:grid-cols-3 lg:grid-cols-1 xl:grid-cols-3">
            {[
              {
                icon: Video,
                title: 'Real video',
                body: 'The seller filmed this exact item with a proof code.',
              },
              {
                icon: ShieldCheck,
                title: 'Money held',
                body: 'You pay Pikzu; the seller is paid only after you confirm.',
              },
              {
                icon: PackageCheck,
                title: 'Check, then release',
                body: 'Not as shown? Record the unboxing and get your money back.',
              },
            ].map(({ icon: Icon, title, body }, i) => (
              <li key={title} className="flex gap-3">
                <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-protected/12 text-protected">
                  <Icon size={19} aria-hidden />
                </span>
                <span>
                  <span className="block text-title-s">
                    {i + 1}. {title}
                  </span>
                  <span className="block text-body-s text-muted">{body}</span>
                </span>
              </li>
            ))}
          </ol>
        </div>
      </section>

      <Rail
        title={`More from @${listing.seller.handle}`}
        items={more}
        loading={shop.isPending}
        error={shop.isError}
        onRetry={() => void shop.refetch()}
        action={
          <Link href={`/@${listing.seller.handle}`} className="text-title-s text-secondary hover:underline">
            Visit shop
          </Link>
        }
      />

      <section className="space-y-3">
        <SectionHeader title="More like this" />
        {similar.isPending ? (
          <GridSkeleton count={10} />
        ) : similar.data?.items.length ? (
          <Masonry items={similar.data.items.filter((l) => l.id !== listing.id)} />
        ) : (
          <p className="text-body-m text-muted">Nothing similar yet.</p>
        )}
      </section>
    </div>
  );
}

function FullscreenPlayer({ listing, onClose }: { listing: ListingCard; onClose(): void }) {
  const ref = useRef<HTMLDialogElement>(null);
  const [paused, setPaused] = useState(false);
  useEffect(() => ref.current?.showModal(), []);
  return (
    <dialog
      ref={ref}
      aria-label={`${listing.title} video`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      className="force-dark fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none animate-fade-in bg-black p-0 backdrop:bg-black"
    >
      <ClipPlayer
        listing={listing}
        mode="play"
        fit="contain"
        paused={paused}
        onPausedChange={setPaused}
        seekOffset="bottom"
      />
      <IconButton
        label="Close full screen"
        variant="glass"
        className="absolute right-3 top-3 z-20"
        onClick={onClose}
      >
        <X size={20} aria-hidden />
      </IconButton>
    </dialog>
  );
}
