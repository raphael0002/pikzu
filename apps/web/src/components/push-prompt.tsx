'use client';

import { BellRing, X } from 'lucide-react';
import { useEffect, useState } from 'react';
import { useMe } from '@/lib/hooks';
import { enablePush, shouldAskPush, snoozePush, syncPush, type PushReason } from '@/lib/push';
import { Button } from './ui/button';
import { useToast } from './ui/toast';

const COPY: Record<PushReason, { title: string; body: string }> = {
  order: {
    title: 'Get order updates',
    body: 'We’ll let you know when your item is packed, shipped and at your door.',
  },
  chat: { title: 'Know when they reply', body: 'Get a notification when the shop answers your message.' },
  offer: {
    title: 'Hear back on your offer',
    body: 'We’ll tell you the moment the seller accepts or counters.',
  },
};

/**
 * The soft ask for web push (§6.15): a small card after a meaningful action (first order,
 * chat or offer), never on page load. The browser prompt only opens after "Turn on". Also keeps
 * this browser's token fresh on signed-in visits.
 */
export function PushPrompt() {
  const me = useMe();
  const toast = useToast();
  const [reason, setReason] = useState<PushReason | null>(null);
  const [busy, setBusy] = useState(false);
  const signedIn = Boolean(me.data);

  useEffect(() => {
    if (signedIn) void syncPush();
  }, [signedIn]);

  useEffect(() => {
    const on = (e: Event) => {
      if (shouldAskPush()) setReason((e as CustomEvent<PushReason>).detail);
    };
    window.addEventListener('pz:ask-push', on);
    return () => window.removeEventListener('pz:ask-push', on);
  }, []);

  if (!reason || !signedIn) return null;
  const copy = COPY[reason];
  const close = () => {
    snoozePush();
    setReason(null);
  };

  return (
    <div
      role="dialog"
      aria-labelledby="push-title"
      aria-describedby="push-body"
      className="fixed inset-x-4 bottom-[calc(96px+env(safe-area-inset-bottom))] z-60 mx-auto max-w-md animate-sheet-up rounded-card bg-surface p-4 shadow-e3 lg:inset-x-auto lg:bottom-6 lg:right-6"
    >
      <div className="flex gap-3">
        <span className="cookie flex size-11 shrink-0 items-center justify-center bg-accent text-accent-ink">
          <BellRing size={20} aria-hidden />
        </span>
        <div className="min-w-0 flex-1">
          <p id="push-title" className="text-title-m">
            {copy.title}
          </p>
          <p id="push-body" className="text-body-s text-muted">
            {copy.body}
          </p>
        </div>
        <button
          type="button"
          aria-label="Not now"
          onClick={close}
          className="press -m-1 flex size-9 shrink-0 items-center justify-center rounded-full text-muted hover:bg-surface-2"
        >
          <X size={18} aria-hidden />
        </button>
      </div>
      <div className="mt-3 flex justify-end gap-2">
        <Button variant="ghost" size="sm" onClick={close}>
          Not now
        </Button>
        <Button
          size="sm"
          loading={busy}
          onClick={async () => {
            setBusy(true);
            try {
              const result = await enablePush();
              if (result === 'granted') toast({ message: 'Notifications are on', tone: 'success' });
              else if (result === 'denied')
                toast({ message: 'Notifications are blocked in your browser settings' });
            } catch {
              toast({ message: 'Couldn’t turn on notifications. Try again later.', tone: 'error' });
            } finally {
              setBusy(false);
              setReason(null);
            }
          }}
        >
          Turn on
        </Button>
      </div>
    </div>
  );
}
