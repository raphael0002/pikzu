'use client';

import { useEffect } from 'react';
import { ErrorState } from '@/components/ui';

export default function RouteError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => console.error(error), [error]);
  return (
    <ErrorState
      title="Something went wrong"
      body="This page didn't load. Try again in a moment."
      onRetry={reset}
    />
  );
}
