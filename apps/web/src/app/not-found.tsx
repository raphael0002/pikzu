import { SearchX } from 'lucide-react';
import { ButtonLink, EmptyState } from '@/components/ui';

export default function NotFound() {
  return (
    <EmptyState
      icon={SearchX}
      title="We couldn't find that"
      body="The item may have sold, or the link is out of date."
      action={
        <>
          <ButtonLink href="/explore">Explore Pikzu</ButtonLink>
          <ButtonLink href="/" variant="tonal">
            Go to feed
          </ButtonLink>
        </>
      }
    />
  );
}
