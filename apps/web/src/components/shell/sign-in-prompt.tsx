'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter } from 'next/navigation';
import { useEffect, useState, useSyncExternalStore } from 'react';
import { SignInForm } from '@/components/sign-in-form';
import { Sheet } from '@/components/ui';
import { announceOverlay } from '@/components/watch/listing-modal';
import { Logo } from './logo';

/**
 * Sign-in prompt for signed-out actions (Save, Follow, Ask, Offer, Buy…), opened in place: no
 * route change, so the page underneath (the feed, its video) does not re-render and the sheet
 * rises smoothly. Direct links to /sign-in still get the full page.
 */
let state: { next: string } | null = null;
const listeners = new Set<() => void>();
const emit = () => listeners.forEach((l) => l());

export function openSignInPrompt(next: string) {
  if (state) return;
  state = { next };
  emit();
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => {
    listeners.delete(l);
  };
};

export function SignInPrompt() {
  const prompt = useSyncExternalStore(
    subscribe,
    () => state,
    () => null,
  );
  const router = useRouter();
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [verifying, setVerifying] = useState(false);

  useEffect(() => {
    if (!prompt) return;
    setVerifying(false);
    setOpen(true);
    announceOverlay(true);
    return () => announceOverlay(false);
  }, [prompt]);

  const close = (then?: () => void) => {
    setOpen(false);
    // Let the sheet's exit animation finish before forgetting the prompt.
    setTimeout(() => {
      state = null;
      emit();
      then?.();
    }, 240);
  };

  if (!prompt) return null;
  return (
    <Sheet
      open={open}
      onClose={() => close()}
      title={verifying ? 'Verify your email' : 'Sign in to continue'}
      description={
        verifying ? 'One quick step before you continue.' : 'Save, follow, chat and buy safely on Pikzu.'
      }
      size="sm"
    >
      <div className="space-y-5">
        {!verifying && (
          <div className="flex justify-center">
            <Logo />
          </div>
        )}
        <SignInForm
          next={prompt.next}
          onVerifying={() => setVerifying(true)}
          onSignedIn={() =>
            close(() => {
              void qc.invalidateQueries();
              router.refresh();
              if (window.location.pathname + window.location.search !== prompt.next) router.push(prompt.next);
            })
          }
        />
      </div>
    </Sheet>
  );
}
