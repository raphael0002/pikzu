import { MapLoader } from '@/components/map/map-loader';

export const metadata = { title: 'Items near you', description: 'Pre-loved items on a map of your area.' };

export default function MapPage() {
  return <MapLoader />;
}
