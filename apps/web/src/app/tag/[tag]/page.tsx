import type { Metadata } from 'next';
import { TagView } from '@/components/catalog/tag-view';

type Params = Promise<{ tag: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const tag = decodeURIComponent((await params).tag).replace(/^#/, '');
  return { title: `#${tag}`, alternates: { canonical: `/tag/${encodeURIComponent(tag)}` } };
}

export default async function TagPage({ params }: { params: Params }) {
  const tag = decodeURIComponent((await params).tag)
    .replace(/^#/, '')
    .slice(0, 40);
  return <TagView tag={tag} />;
}
