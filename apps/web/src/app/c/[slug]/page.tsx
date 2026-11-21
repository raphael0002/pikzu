import { permanentRedirect } from 'next/navigation';

type Params = Promise<{ slug: string }>;
type Search = Promise<Record<string, string | string[] | undefined>>;

/**
 * One results page: a category is search scoped to it (breadcrumbs, banner, filters and tabs
 * all live in SearchView). Old /c/slug links and the sitemap keep working through this redirect.
 */
export default async function CategoryPage({
  params,
  searchParams,
}: {
  params: Params;
  searchParams: Search;
}) {
  const { slug } = await params;
  const query = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams)) if (typeof v === 'string') query.set(k, v);
  query.set('category', slug);
  permanentRedirect(`/search?${query}`);
}
