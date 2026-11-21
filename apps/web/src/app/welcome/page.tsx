'use client';

import { useRouter } from 'next/navigation';
import { InterestPicker } from '@/components/onboarding/interest-picker';

export default function WelcomePage() {
  const router = useRouter();
  return (
    <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
      <header className="space-y-2 animate-rise-in">
        <h1 className="text-display-m">What are you into?</h1>
        <p className="text-body-l text-muted">
          Pick a few and your feed starts there. Change it any time in Account → Display.
        </p>
      </header>
      <InterestPicker onSaved={() => router.push('/')} onSkip={() => router.push('/')} />
    </div>
  );
}
