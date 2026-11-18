'use client';

import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { BadgeCheck, Hourglass, Lock, TriangleAlert } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card, Page } from '@/components/ui';
import { api, errorMessage } from '@/lib/api';

interface Kyc {
  status: 'none' | 'pending' | 'verified' | 'rejected';
  note?: string | null;
}
const ID_TYPES = [
  ['citizenship', 'Citizenship certificate'],
  ['national_id', 'National ID card'],
  ['passport', 'Passport'],
  ['driving_license', 'Driving licence'],
] as const;
const STATUS = {
  none: {
    icon: Lock,
    title: 'Not verified yet',
    body: 'Takes 2 minutes: your legal name, ID number and a photo of your ID.',
  },
  pending: {
    icon: Hourglass,
    title: 'In review',
    body: 'We check documents within 2 working days and tell you by notification.',
  },
  verified: { icon: BadgeCheck, title: 'You are verified', body: 'Your shop shows the verified badge.' },
  rejected: { icon: TriangleAlert, title: 'Not approved', body: 'Please send clearer photos of your ID.' },
};

/** Uploads one file to private storage through a presigned URL; returns its key. */
async function upload(file: File): Promise<string> {
  const target = await api<{ key: string; uploadUrl: string; headers: Record<string, string> }>(
    '/kyc/uploads',
    {
      method: 'POST',
      json: { contentType: file.type },
    },
  );
  const res = await fetch(target.uploadUrl, { method: 'PUT', headers: target.headers, body: file });
  if (!res.ok) throw new Error('Upload failed. Please try again.');
  return target.key;
}

export default function VerificationPage() {
  const client = useQueryClient();
  const kyc = useQuery({ queryKey: ['kyc'], queryFn: () => api<Kyc>('/kyc') });
  const [files, setFiles] = useState<File[]>([]);
  const submit = useMutation({
    mutationFn: async (f: { legalName: string; idType: string; idNumber: string }) => {
      const documentKeys = await Promise.all(files.map(upload));
      return api('/kyc', { method: 'POST', json: { ...f, documentKeys } });
    },
    onSuccess: () => void client.invalidateQueries({ queryKey: ['kyc'] }),
  });
  const status = kyc.data?.status ?? 'none';
  const s = STATUS[status];
  const onSubmit = (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    submit.mutate({
      legalName: String(f.get('legalName')).trim(),
      idType: String(f.get('idType')),
      idNumber: String(f.get('idNumber')).trim(),
    });
  };
  return (
    <Page title="Verification">
      <Card className="flex items-center gap-4">
        <s.icon size={28} className="shrink-0 text-accent" aria-hidden />
        <div>
          <p className="font-semibold">{s.title}</p>
          <p className="text-sm text-muted">
            {status === 'rejected' && kyc.data?.note ? kyc.data.note : s.body}
          </p>
        </div>
      </Card>
      <Card className="space-y-2 text-sm">
        <p className="font-semibold">What you get</p>
        <p>
          A verified badge on your shop and items, permission to sell phones and items over Rs 15,000, and
          payouts with fewer checks.
        </p>
      </Card>
      {(status === 'none' || status === 'rejected') && (
        <Card>
          <form onSubmit={onSubmit} className="space-y-4">
            <label className="block space-y-1">
              <span className="text-sm font-medium">Legal name (as on your ID)</span>
              <input
                name="legalName"
                required
                minLength={3}
                maxLength={100}
                className="tap w-full rounded-card border border-border bg-bg px-3 outline-none focus:border-accent"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">ID type</span>
              <select name="idType" className="tap w-full rounded-card border border-border bg-bg px-3">
                {ID_TYPES.map(([k, v]) => (
                  <option key={k} value={k}>
                    {v}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">ID number</span>
              <input
                name="idNumber"
                required
                minLength={4}
                maxLength={30}
                className="tap w-full rounded-card border border-border bg-bg px-3 outline-none focus:border-accent"
              />
            </label>
            <label className="block space-y-1">
              <span className="text-sm font-medium">
                Photos of your ID (front and back, JPG, PNG, WebP or PDF)
              </span>
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp,application/pdf"
                multiple
                onChange={(e) => setFiles(Array.from(e.target.files ?? []).slice(0, 4))}
                className="block w-full text-sm"
              />
            </label>
            <p className="text-xs text-muted">
              Only Pikzu staff can see your documents. They are stored encrypted and never shown to buyers.
            </p>
            {submit.isError && <Alert tone="error">{errorMessage(submit.error)}</Alert>}
            <Button type="submit" disabled={submit.isPending || files.length === 0}>
              {submit.isPending ? 'Uploading…' : 'Submit for review'}
            </Button>
          </form>
        </Card>
      )}
    </Page>
  );
}
