import { notFound } from 'next/navigation';
import { SellFlow, type SellStep } from '@/components/sell/sell-flow';

export const metadata = { title: 'Sell an item' };

const STEPS: SellStep[] = ['category', 'details', 'media', 'done'];

/** /sell, /sell/details, /sell/media, /sell/done: one flow, state kept in the draft. */
export default async function SellPage({ params }: { params: Promise<{ step?: string[] }> }) {
  const { step } = await params;
  const s = (step?.[0] ?? 'category') as SellStep;
  if ((step?.length ?? 0) > 1 || !STEPS.includes(s)) notFound();
  return <SellFlow step={s} />;
}
