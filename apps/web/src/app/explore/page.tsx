import { ExploreView } from '@/components/explore/explore-view';
import type { Banner } from '@/lib/ads';
import { serverApi } from '@/lib/server-api';

export const metadata = {
  title: 'Explore',
  description: 'Pre-loved finds across Nepal: browse every category as short videos.',
};

export default async function ExplorePage() {
  // Server-fetched so the hero image (the LCP) is in the HTML and preloaded.
  const banners = await serverApi<Banner[]>('/banners?placement=explore&track=client', {
    revalidate: 120,
    public: true,
  }).catch(() => null);
  return <ExploreView banners={banners} />;
}
