'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useState } from 'react';
import type { ListingCard } from '@/lib/types';
import { Sheet } from '../ui/sheet';
import { WatchView } from './watch-view';

/** Tells the feed (and anything else playing) to pause while an overlay is up. */
export function announceOverlay(open: boolean) {
  window.dispatchEvent(new CustomEvent('pz:overlay', { detail: open }));
}

export function ListingModal({ listing }: { listing: ListingCard }) {
  const router = useRouter();
  const [open, setOpen] = useState(true);
  useEffect(() => {
    announceOverlay(true);
    return () => announceOverlay(false);
  }, []);
  const close = () => {
    setOpen(false);
    setTimeout(() => router.back(), 200);
  };
  return (
    <Sheet
      open={open}
      onClose={close}
      title={listing.title}
      hideTitle
      size="xl"
      className="sm:max-w-[1200px]"
    >
      <div className="-mx-5 -mb-5 sm:-mx-6">
        <WatchView listing={listing} variant="modal" onClose={close} />
      </div>
    </Sheet>
  );
}
