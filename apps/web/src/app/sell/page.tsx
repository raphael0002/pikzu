import Link from 'next/link';
import { Card, Page } from '@/components/ui';

export const metadata = { title: 'Sell on Pikzu' };

/** Proof clips are recorded only in the guided in-app recorder (plan: "What stays in the app"). */
export default function SellPage() {
  return (
    <Page title="Sell with a proof video">
      <Card className="space-y-3">
        <p>
          Every Pikzu listing has a 15-second clip recorded in our Android app, with on-screen steps for your
          category and a proof code, so buyers trust what they see.
        </p>
        <ol className="list-decimal space-y-1 pl-5 text-muted">
          <li>Install Pikzu for Android and sign in with this account.</li>
          <li>Tap Sell, follow the prompts and record.</li>
          <li>Set your price. You keep 100% — buyers pay the protection fee.</li>
        </ol>
      </Card>
      <p className="text-sm text-muted">
        Already selling? Manage orders, pickups and payouts in the{' '}
        <Link href="/seller" className="text-text underline">
          seller hub
        </Link>
        .
      </p>
    </Page>
  );
}
