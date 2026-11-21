import { Suspense } from 'react';
import { SearchView } from '@/components/search/search-view';
import { ResultsSkeleton } from '@/components/ui';

export const metadata = { title: 'Search' };

export default function SearchPage() {
  return (
    <Suspense fallback={<ResultsSkeleton />}>
      <SearchView />
    </Suspense>
  );
}
