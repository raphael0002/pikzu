'use client';

import { MapPin } from 'lucide-react';
import { useState } from 'react';
import { EmptyState, Feed } from '@/components/feed';

/** Nearby needs the visitor's location; ask only when they choose to. */
export default function NearbyPage() {
  const [location, setLocation] = useState<{ lat: number; lng: number }>();
  const [error, setError] = useState<string>();

  if (location) return <Feed tab="nearby" location={location} />;
  return (
    <div className="flex flex-col items-center">
      <EmptyState title="Find items near you" body="We use your location only to sort clips by distance." />
      <button
        type="button"
        className="tap -mt-24 flex items-center gap-2 rounded-card bg-accent px-6 font-semibold text-accent-ink"
        onClick={() =>
          navigator.geolocation.getCurrentPosition(
            (p) => setLocation({ lat: p.coords.latitude, lng: p.coords.longitude }),
            () => setError('Location permission was denied. Enable it in your browser settings.'),
            { enableHighAccuracy: false, timeout: 10_000 },
          )
        }
      >
        <MapPin size={18} aria-hidden /> Use my location
      </button>
      {error && <p className="mt-4 text-sm text-danger">{error}</p>}
    </div>
  );
}
