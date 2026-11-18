'use client';

import { formatNpr } from '@pikzu/contracts';
import { Alert, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface ModerationCase {
  id: string;
  status: 'pending' | 'flagged';
  source: 'auto' | 'imei' | 'report';
  labels: string[];
  createdAt: string;
  listing: {
    id: string;
    title: string;
    description: string;
    pricePaisa: number;
    categorySlug: string;
    specs: Record<string, unknown>;
    proofCode: string;
    seller: { handle: string; completedOrders: number; kycStatus: string };
    media: { status: string; clipUrl: string; posterUrl: string | null } | null;
  };
}

/** Target: review flagged listings within 2 hours. Flagged (prohibited wording) first. */
export default function ModerationPage() {
  const { list, act } = useQueue<ModerationCase>('moderation', '/admin/moderation');
  const decide = (c: ModerationCase, decision: 'approve' | 'reject', imeiResult?: 'clear' | 'blocked') => {
    const note =
      decision === 'reject' || imeiResult === 'blocked' ? askNote('Reason shown to the seller') : 'ok';
    if (!note) return;
    act.mutate({
      url: `/admin/moderation/${c.id}/decision`,
      body: { decision, note, ...(imeiResult ? { imeiResult } : {}) },
    });
  };
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">Moderation</h1>
      {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
      {list.data?.length === 0 && <p className="text-muted">Queue is empty.</p>}
      {list.data?.map((c) => (
        <Card key={c.id} className="grid gap-4 md:grid-cols-[240px_1fr]">
          {c.listing.media?.clipUrl ? (
            <video
              src={c.listing.media.clipUrl}
              poster={c.listing.media.posterUrl ?? undefined}
              controls
              muted
              className="aspect-[9/16] w-full rounded-card bg-bg object-cover"
            />
          ) : (
            <div className="aspect-[9/16] rounded-card bg-bg" />
          )}
          <div className="space-y-2">
            <div className="flex flex-wrap gap-2">
              {c.labels.map((l) => (
                <span
                  key={l}
                  className={`rounded-full px-2 py-0.5 text-xs ${c.status === 'flagged' ? 'bg-danger/15 text-danger' : 'bg-progress/15 text-progress'}`}
                >
                  {l}
                </span>
              ))}
            </div>
            <h2 className="text-lg font-semibold">{c.listing.title}</h2>
            <p className="text-sm text-muted">
              @{c.listing.seller.handle} · {c.listing.seller.completedOrders} sales · KYC{' '}
              {c.listing.seller.kycStatus} · {c.listing.categorySlug} · {formatNpr(c.listing.pricePaisa)}
            </p>
            <p className="text-sm">{c.listing.description}</p>
            <p className="text-sm">
              Proof code to look for in the clip:{' '}
              <span className="font-mono text-lg">{c.listing.proofCode}</span>
            </p>
            <pre className="overflow-x-auto rounded-card bg-bg p-2 text-xs">
              {JSON.stringify(c.listing.specs, null, 2)}
            </pre>
            <div className="flex flex-wrap gap-2">
              {c.source === 'imei' ? (
                <>
                  <Button onClick={() => decide(c, 'approve', 'clear')}>MDMS clear — approve</Button>
                  <Button variant="danger" onClick={() => decide(c, 'reject', 'blocked')}>
                    MDMS blocked — reject
                  </Button>
                </>
              ) : (
                <>
                  <Button onClick={() => decide(c, 'approve')}>Approve</Button>
                  <Button variant="danger" onClick={() => decide(c, 'reject')}>
                    Reject
                  </Button>
                </>
              )}
            </div>
          </div>
        </Card>
      ))}
    </div>
  );
}
