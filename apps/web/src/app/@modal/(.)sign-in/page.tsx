'use client';

import { useQueryClient } from '@tanstack/react-query';
import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useEffect, useState } from 'react';
import { Logo } from '@/components/shell/logo';
import { SignInForm, safeNextPath } from '@/components/sign-in-form';
import { Sheet } from '@/components/ui';
import { announceOverlay } from '@/components/watch/listing-modal';

/**
 * In-app trips to /sign-in (a signed-out tap on Save, Follow, Ask, Offer, Buy, …) open this
 * popup over the page instead of leaving it; signing in closes it and stays put (or goes to
 * `next` when that is somewhere else). A refresh or a direct link shows the full page.
 */
function SignInPopup() {
  const router = useRouter();
  const qc = useQueryClient();
  const next = safeNextPath(useSearchParams().get('next'));
  const [open, setOpen] = useState(true);
  const [verifying, setVerifying] = useState(false);
  // The feed pauses under the sheet (no video decoding behind the dimmed backdrop).
  useEffect(() => {
    announceOverlay(true);
    return () => announceOverlay(false);
  }, []);
  const close = (then?: () => void) => {
    setOpen(false);
    setTimeout(() => {
      router.back();
      then?.();
    }, 200);
  };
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
          next={next}
          onVerifying={() => setVerifying(true)}
          onSignedIn={() =>
            close(() => {
              void qc.invalidateQueries();
              router.refresh();
              // ponytail: back() lands asynchronously; then go on if `next` is another page.
              setTimeout(() => {
                if (window.location.pathname + window.location.search !== next) router.push(next);
              }, 120);
            })
          }
        />
      </div>
    </Sheet>
  );
}

export default function InterceptedSignIn() {
  return (
    <Suspense>
      <SignInPopup />
    </Suspense>
  );
}
