'use client';

import clsx from 'clsx';
import { Heart, MessageCircle } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import posthog from 'posthog-js';
import { ApiError, api } from '@/lib/api';
import type { ListingCard } from '@/lib/types';

/** Buy / Offer (via chat) / Save. Signed-out visitors are sent to sign in and back. */
export function ListingActions({ listing, compact = false }: { listing: ListingCard; compact?: boolean }) {
  const router = useRouter();
  const [saved, setSaved] = useState(listing.saved);
  const [busy, setBusy] = useState(false);
  const here = typeof window === 'undefined' ? '/' : window.location.pathname;

  const requireAuth = (error: unknown) => {
    if (error instanceof ApiError && error.status === 401)
      router.push(`/sign-in?next=${encodeURIComponent(here)}`);
  };

  const toggleSave = async () => {
    const next = !saved;
    setSaved(next);
    try {
      await api(`/listings/${listing.id}/save`, { method: next ? 'POST' : 'DELETE' });
      if (next) posthog.capture('listing_saved', { source: compact ? 'listing_grid' : 'listing_detail' });
    } catch (error) {
      setSaved(!next);
      requireAuth(error);
    }
  };

  const chat = async () => {
    setBusy(true);
    try {
      const { id } = await api<{ id: string }>('/conversations', {
        method: 'POST',
        json: { listingId: listing.id },
      });
      posthog.capture('seller_contact_started', { contact_type: listing.negotiable ? 'offer' : 'question' });
      router.push(`/inbox/${id}`);
    } catch (error) {
      requireAuth(error);
    } finally {
      setBusy(false);
    }
  };

  const sold = listing.status !== 'active';
  return (
    <div className={clsx('flex items-center gap-2', compact ? 'w-full' : '')}>
      <Link
        href={sold ? '#' : `/checkout/${listing.id}`}
        aria-disabled={sold}
        className={clsx(
          'tap flex flex-1 items-center justify-center rounded-card px-5 font-semibold',
          sold ? 'pointer-events-none bg-surface-2 text-muted' : 'bg-accent text-accent-ink hover:opacity-90',
        )}
      >
        {sold ? (listing.status === 'sold' ? 'Sold' : 'Reserved') : 'Buy'}
      </Link>
      <button
        type="button"
        onClick={chat}
        disabled={busy || sold}
        className="tap flex items-center justify-center gap-2 rounded-card bg-surface-2 px-4 font-medium disabled:opacity-50"
      >
        <MessageCircle size={18} aria-hidden /> {listing.negotiable ? 'Offer' : 'Ask'}
      </button>
      <button
        type="button"
        onClick={toggleSave}
        aria-pressed={saved}
        aria-label={saved ? 'Remove from saved' : 'Save'}
        className="tap flex items-center justify-center rounded-card bg-surface-2"
      >
        <Heart size={20} className={saved ? 'fill-accent text-accent' : ''} />
      </button>
    </div>
  );
}
