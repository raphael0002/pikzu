import { OG_SIZE, ogApi, ogCard } from '@/lib/og';
import type { Category } from '@/lib/types';

export const alt = 'A category on Pikzu';
export const size = OG_SIZE;
export const contentType = 'image/png';

export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const category = (await ogApi<Category[]>('/categories'))?.find((c) => c.slug === slug);
  if (!category) return ogCard({ title: 'Pre-loved in Nepal', subtitle: 'Find it on Pikzu.' });
  return ogCard({
    eyebrow: 'Pre-loved in Nepal',
    title: category.name.en,
    subtitle: 'A real video of every item, and your money held until you confirm it.',
    photos: category.covers,
    stats: category.liveCount ? [`${category.liveCount.toLocaleString('en-IN')} items`] : [],
  });
}
