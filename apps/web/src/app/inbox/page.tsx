import { MessageCircle } from 'lucide-react';
import { EmptyState } from '@/components/ui';

export const metadata = { title: 'Messages' };

/** Desktop placeholder beside the list (phones show the list itself). */
export default function InboxHome() {
  return (
    <div className="flex h-full w-full items-center justify-center">
      <EmptyState
        icon={MessageCircle}
        title="Your messages"
        body="Pick a chat to read it. Offers, photos and shared items all live here."
        compact
      />
    </div>
  );
}
