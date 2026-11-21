'use client';

import { useRouter, useSearchParams } from 'next/navigation';
import { Suspense, useState } from 'react';
import { AuthShell } from '@/components/auth-shell';
import { SignInForm, safeNextPath } from '@/components/sign-in-form';

function SignInPageBody() {
  const router = useRouter();
  const next = safeNextPath(useSearchParams().get('next'));
  const [verifying, setVerifying] = useState(false);
  return (
    <AuthShell
      title={verifying ? 'Verify your email' : 'Welcome back'}
      subtitle={verifying ? 'One quick step before you continue.' : 'Sign in to buy, sell and chat on Pikzu.'}
    >
      <SignInForm
        next={next}
        onVerifying={() => setVerifying(true)}
        onSignedIn={() => {
          router.replace(next);
          router.refresh();
        }}
      />
    </AuthShell>
  );
}

export default function SignInPage() {
  return (
    <Suspense>
      <SignInPageBody />
    </Suspense>
  );
}
