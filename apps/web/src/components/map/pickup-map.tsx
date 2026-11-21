'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import type { Map as MlMap } from 'maplibre-gl';
import { useEffect, useRef } from 'react';
import { TOKENS } from '@/lib/tokens';
import { mapStyle } from './map-style';

/** A ~1 km circle polygon around a point (pickup areas are approximate on purpose). */
function circle(lat: number, lng: number, km = 1, steps = 64) {
  const coords: [number, number][] = [];
  for (let i = 0; i <= steps; i++) {
    const a = (i / steps) * 2 * Math.PI;
    coords.push([
      lng + (km / (111.32 * Math.cos((lat * Math.PI) / 180))) * Math.cos(a),
      lat + (km / 110.57) * Math.sin(a),
    ]);
  }
  return {
    type: 'Feature' as const,
    properties: {},
    geometry: { type: 'Polygon' as const, coordinates: [coords] },
  };
}

/** Static map of the approximate pickup area (watch page). maplibre-gl loads on demand. */
export default function PickupMap({ lat, lng }: { lat: number; lng: number }) {
  const el = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let map: MlMap | undefined;
    let cancelled = false;
    void import('maplibre-gl').then(({ Map, setWorkerUrl }) => {
      if (cancelled || !el.current) return;
      setWorkerUrl('/maplibre-gl-worker.mjs');
      map = new Map({
        container: el.current,
        style: mapStyle(),
        center: [lng, lat],
        zoom: 13.2,
        interactive: false,
        attributionControl: { compact: true },
      });
      map.on('load', () => {
        map?.addSource('area', { type: 'geojson', data: circle(lat, lng) });
        map?.addLayer({
          id: 'area-fill',
          type: 'fill',
          source: 'area',
          paint: { 'fill-color': TOKENS.color.accent, 'fill-opacity': 0.22 },
        });
        map?.addLayer({
          id: 'area-line',
          type: 'line',
          source: 'area',
          paint: { 'line-color': TOKENS.color.accent, 'line-width': 2 },
        });
      });
    });
    return () => {
      cancelled = true;
      map?.remove();
    };
  }, [lat, lng]);
  return (
    <div ref={el} className="h-full w-full" role="img" aria-label="Map of the approximate pickup area" />
  );
}
