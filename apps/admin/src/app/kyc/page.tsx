'use client';

import { Alert, Button, Card } from '@/components/ui';
import { errorMessage } from '@/lib/api';
import { askNote, useQueue } from '@/lib/hooks';

interface Submission {
  id: string;
  legalName: string;
  idType: string;
  idNumber: string;
  documents: string[];
  submittedAt: string;
}

export default function KycPage() {
  const { list, act } = useQueue<Submission>('kyc', '/admin/kyc');
  return (
    <div className="space-y-4">
      <h1 className="text-2xl font-bold">KYC review</h1>
      {act.isError && <Alert tone="error">{errorMessage(act.error)}</Alert>}
      {list.data?.length === 0 && <p className="text-muted">Nothing to review.</p>}
      {list.data?.map((s) => (
        <Card key={s.id} className="space-y-2">
          <p className="font-semibold">{s.legalName}</p>
          <p className="text-sm text-muted">
            {s.idType.replace('_', ' ')} · {s.idNumber} · submitted{' '}
            {new Date(s.submittedAt).toLocaleString('en-GB')}
          </p>
          <div className="flex flex-wrap gap-2 text-sm">
            {s.documents.map((url, i) => (
              <a key={url} href={url} target="_blank" rel="noreferrer" className="underline">
                Document {i + 1}
              </a>
            ))}
          </div>
          <div className="flex gap-2">
            <Button
              onClick={() =>
                act.mutate({ url: `/admin/kyc/${s.id}/decision`, body: { decision: 'approve' } })
              }
            >
              Approve
            </Button>
            <Button
              variant="danger"
              onClick={() => {
                const note = askNote('Reason (shown to the seller)');
                if (note)
                  act.mutate({ url: `/admin/kyc/${s.id}/decision`, body: { decision: 'reject', note } });
              }}
            >
              Reject
            </Button>
          </div>
        </Card>
      ))}
    </div>
  );
}
