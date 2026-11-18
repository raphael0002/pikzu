'use client';

import { formatNpr } from '@pikzu/contracts';
import { useMutation, useQuery } from '@tanstack/react-query';
import Link from 'next/link';
import { useState, type FormEvent } from 'react';
import { Alert, Button, Card } from '@/components/ui';
import { LegalDocument } from '@/components/legal-document';
import { ApiError, api, errorMessage } from '@/lib/api';

interface Platform {
  legalName: string;
  address: string;
  panVat: string;
  ecomListingNo: string;
  support: { officer: string; email: string; phone: string | null; responseDays: number };
  buyerProtection: {
    basePaisa: number;
    lowRateBps: number;
    tierBreakPaisa: number;
    highRateBps: number;
    feeCapPaisa: number;
    refundDays: number;
  };
}

const CATEGORIES = ['order', 'refund', 'payment', 'delivery', 'account', 'privacy', 'other'] as const;

/** About Pikzu: company details (E-commerce Act), fees, and formal complaints (15-day recorded response). */
export default function AboutPage() {
  const info = useQuery({ queryKey: ['platform'], queryFn: () => api<Platform>('/platform') });
  const [category, setCategory] = useState<(typeof CATEGORIES)[number]>('order');
  const [description, setDescription] = useState('');
  const submit = useMutation({
    mutationFn: () =>
      api<{ dueAt: string }>('/grievances', { method: 'POST', json: { category, description } }),
  });

  const onSubmit = (e: FormEvent) => {
    e.preventDefault();
    submit.mutate();
  };

  const p = info.data;
  return (
    <LegalDocument
      current="/about"
      title="About Pikzu"
      summary="Who runs Pikzu, the fees we charge, and how to make a formal complaint (answered within 15 days, as the E-commerce Act requires). For everyday help, use the help desk."
      updated="17 November 2026"
      sections={[]}
    >
      {p && (
        <Card className="space-y-1 text-sm">
          <p className="font-semibold">{p.legalName}</p>
          <p>{p.address}</p>
          <p>PAN/VAT: {p.panVat}</p>
          <p>E-commerce listing (DoCSCP): {p.ecomListingNo}</p>
          <p>
            Complaints officer: {p.support.officer} ·{' '}
            <a className="underline" href={`mailto:${p.support.email}`}>
              {p.support.email}
            </a>
            {p.support.phone ? ` · ${p.support.phone}` : ''}
          </p>
          <p className="pt-2 text-muted">
            Buyer Protection fee: {formatNpr(p.buyerProtection.basePaisa)} +{' '}
            {p.buyerProtection.lowRateBps / 100}% of the first {formatNpr(p.buyerProtection.tierBreakPaisa)} +{' '}
            {p.buyerProtection.highRateBps / 100}% above, capped at {formatNpr(p.buyerProtection.feeCapPaisa)}
            . Failed payments are refunded within {p.buyerProtection.refundDays} days.
          </p>
        </Card>
      )}

      <Card className="space-y-3">
        <h2 className="font-semibold">Raise a complaint</h2>
        <p className="text-sm text-muted">
          We record a response within {p?.support.responseDays ?? 15} days.
        </p>
        {submit.isSuccess ? (
          <Alert tone="success">
            Received. We will respond by {new Date(submit.data.dueAt).toLocaleDateString('en-GB')}.
            You&apos;ll get a notification — see{' '}
            <Link href="/account" className="underline">
              Me
            </Link>
            .
          </Alert>
        ) : (
          <form onSubmit={onSubmit} className="space-y-3">
            <label className="block space-y-1 text-sm">
              <span className="font-medium">Topic</span>
              <select
                value={category}
                onChange={(e) => setCategory(e.target.value as (typeof CATEGORIES)[number])}
                className="tap w-full rounded-card border border-border bg-surface px-3 capitalize"
              >
                {CATEGORIES.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </select>
            </label>
            <textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              rows={4}
              placeholder="Tell us what happened (order number helps)"
              className="w-full rounded-card border border-border bg-surface p-3 text-sm"
              aria-label="Complaint"
            />
            {submit.isError && (
              <Alert tone="error">
                {submit.error instanceof ApiError && submit.error.status === 401
                  ? 'Please sign in to raise a complaint.'
                  : errorMessage(submit.error)}
              </Alert>
            )}
            <Button type="submit" disabled={submit.isPending || description.trim().length < 10}>
              Submit
            </Button>
          </form>
        )}
      </Card>
    </LegalDocument>
  );
}
