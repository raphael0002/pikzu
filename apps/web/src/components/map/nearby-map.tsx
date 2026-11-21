'use client';

import 'maplibre-gl/dist/maplibre-gl.css';
import { formatNpr } from '@pikzu/contracts';
import { useQuery } from '@tanstack/react-query';
import clsx from 'clsx';
import { ArrowLeft, List, LocateFixed, Map as MapIcon, Search, SlidersHorizontal, X } from 'lucide-react';
import type { GeoJSONSource, Map as MlMap } from 'maplibre-gl';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '@/lib/api';
import { listingHref } from '@/lib/categories';
import { useDebounced } from '@/lib/hooks';
import { compactNpr, priceNow } from '@/lib/price';
import { TOKENS } from '@/lib/tokens';
import type { Category, ListingCard } from '@/lib/types';
import { Price } from '../price';
import { Button, Chip, ChipRow, Field, IconButton, Img, Sheet } from '../ui';
import { KATHMANDU, NEPAL_BOUNDS, mapStyle } from './map-style';

type Sort = 'nearest' | 'cheapest' | 'newest';
interface Filters {
  sort: Sort;
  min?: number;
  max?: number;
}
interface Bounds {
  minLat: number;
  minLng: number;
  maxLat: number;
  maxLng: number;
}

const PRESETS: { label: string; min?: number; max?: number }[] = [
  { label: 'Under 1k', max: 1000 },
  { label: '1k–5k', min: 1000, max: 5000 },
  { label: '5k–20k', min: 5000, max: 20000 },
  { label: '20k+', min: 20000 },
];
const SORTS: [Sort, string][] = [
  ['nearest', 'Nearest'],
  ['cheapest', 'Cheapest'],
  ['newest', 'Newest'],
];

const clampBounds = (b: Bounds): Bounds => ({
  minLat: Math.max(26, Math.min(31, b.minLat)),
  maxLat: Math.max(26, Math.min(31, b.maxLat)),
  minLng: Math.max(79.5, Math.min(89, b.minLng)),
  maxLng: Math.max(79.5, Math.min(89, b.maxLng)),
});

/** Rounded pill image used behind price labels (stretchable, so text fits). */
function pillImage(fill: string, stroke: string) {
  const w = 48;
  const h = 32;
  const r = 16;
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.fillStyle = fill;
  ctx.strokeStyle = stroke;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.roundRect(1, 1, w - 2, h - 2, r - 1);
  ctx.fill();
  ctx.stroke();
  return {
    image: ctx.getImageData(0, 0, w, h),
    options: {
      pixelRatio: 2,
      stretchX: [[r, w - r]] as [number, number][],
      stretchY: [[r - 2, h - r + 2]] as [number, number][],
      content: [10, 4, w - 10, h - 4] as [number, number, number, number],
    },
  };
}

/**
 * Nearby map (§6.8): price pins with clusters (radius 46), reload on move end (300 ms) inside
 * Nepal, a glass search field, filters (sort, price presets, min/max), category chips, a status
 * pill and my-location. Desktop: list on the left linked to the map. Phone: full-screen map
 * with a snapping card rail; swiping selects the pin.
 */
export default function NearbyMap() {
  const router = useRouter();
  const container = useRef<HTMLDivElement>(null);
  const map = useRef<MlMap | null>(null);
  const [ready, setReady] = useState(false);
  const [bounds, setBounds] = useState<Bounds | null>(null);
  const settled = useDebounced(bounds, 300);
  const [q, setQ] = useState('');
  const term = useDebounced(q.trim(), 400);
  const [category, setCategory] = useState<string | undefined>();
  const [filters, setFilters] = useState<Filters>({ sort: 'nearest' });
  const [sheet, setSheet] = useState(false);
  const [list, setList] = useState(false);
  const [selected, setSelected] = useState<string | null>(null);
  const [aroundKtm, setAroundKtm] = useState(true);
  const rail = useRef<HTMLUListElement>(null);
  const listRef = useRef<HTMLUListElement>(null);

  const categories = useQuery({
    queryKey: ['categories'],
    queryFn: () => api<Category[]>('/categories'),
    staleTime: 300_000,
  });

  const params = useMemo(() => {
    if (!settled) return null;
    const b = clampBounds(settled);
    if (b.minLat >= b.maxLat || b.minLng >= b.maxLng) return null;
    const p = new URLSearchParams({
      minLat: b.minLat.toFixed(5),
      minLng: b.minLng.toFixed(5),
      maxLat: b.maxLat.toFixed(5),
      maxLng: b.maxLng.toFixed(5),
      sort: filters.sort,
      limit: '60',
    });
    if (term) p.set('q', term);
    if (category) p.set('category', category);
    if (filters.min !== undefined) p.set('minPrice', String(filters.min));
    if (filters.max !== undefined) p.set('maxPrice', String(filters.max));
    return p.toString();
  }, [settled, term, category, filters]);

  const results = useQuery({
    queryKey: ['map', params],
    queryFn: () => api<{ items: ListingCard[]; total: number }>(`/map?${params}`),
    enabled: Boolean(params),
    placeholderData: (prev) => prev,
  });
  const items = useMemo(() => (results.data?.items ?? []).filter((l) => l.area), [results.data]);

  // Map setup (once).
  useEffect(() => {
    let cancelled = false;
    void import('maplibre-gl').then(({ Map, setWorkerUrl, AttributionControl }) => {
      if (cancelled || !container.current) return;
      setWorkerUrl('/maplibre-gl-worker.mjs');
      const m = new Map({
        container: container.current,
        style: mapStyle(),
        center: [KATHMANDU.lng, KATHMANDU.lat],
        zoom: 12.5,
        maxBounds: NEPAL_BOUNDS,
        attributionControl: false,
      });
      m.addControl(new AttributionControl({ compact: true }), 'bottom-left');
      map.current = m;
      const updateBounds = () => {
        const b = m.getBounds();
        setBounds({ minLat: b.getSouth(), minLng: b.getWest(), maxLat: b.getNorth(), maxLng: b.getEast() });
      };
      m.on('load', () => {
        const pill = pillImage(TOKENS.colorLight.surface, TOKENS.colorLight.borderStrong);
        const active = pillImage(TOKENS.color.accent, TOKENS.color.ink);
        m.addImage('pill', pill.image, pill.options);
        m.addImage('pill-active', active.image, active.options);
        m.addSource('items', {
          type: 'geojson',
          data: { type: 'FeatureCollection', features: [] },
          cluster: true,
          clusterRadius: 46,
          clusterMaxZoom: 16,
          promoteId: 'id',
        });
        m.addLayer({
          id: 'clusters',
          type: 'circle',
          source: 'items',
          filter: ['has', 'point_count'],
          paint: {
            'circle-color': TOKENS.color.ink,
            'circle-radius': ['step', ['get', 'point_count'], 18, 10, 22, 30, 28],
            'circle-stroke-width': 3,
            'circle-stroke-color': TOKENS.color.accent,
          },
        });
        m.addLayer({
          id: 'cluster-count',
          type: 'symbol',
          source: 'items',
          filter: ['has', 'point_count'],
          layout: {
            'text-field': ['get', 'point_count_abbreviated'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 13,
          },
          paint: { 'text-color': TOKENS.colorLight.surface },
        });
        m.addLayer({
          id: 'pins',
          type: 'symbol',
          source: 'items',
          filter: ['!', ['has', 'point_count']],
          layout: {
            'icon-image': 'pill',
            'icon-text-fit': 'both',
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 13,
            'icon-allow-overlap': true,
            'text-allow-overlap': true,
          },
          paint: { 'text-color': TOKENS.color.ink },
        });
        m.addLayer({
          id: 'pin-selected',
          type: 'symbol',
          source: 'items',
          filter: ['==', ['get', 'id'], ''],
          layout: {
            'icon-image': 'pill-active',
            'icon-text-fit': 'both',
            'text-field': ['get', 'label'],
            'text-font': ['Noto Sans Bold'],
            'text-size': 14,
            'icon-allow-overlap': true,
            'text-allow-overlap': true,
          },
          paint: { 'text-color': TOKENS.color.ink },
        });
        m.on('click', 'clusters', async (e) => {
          const f = e.features?.[0];
          if (!f) return;
          const src = m.getSource('items') as GeoJSONSource;
          const zoom = await src.getClusterExpansionZoom(f.properties.cluster_id as number);
          m.easeTo({
            center: (f.geometry as unknown as { coordinates: [number, number] }).coordinates,
            zoom,
          });
        });
        const pick = (e: { features?: { properties: Record<string, unknown> }[] }) => {
          const id = e.features?.[0]?.properties.id as string | undefined;
          if (id) setSelected(id);
        };
        m.on('click', 'pins', pick);
        m.on('click', 'pin-selected', pick);
        for (const layer of ['clusters', 'pins', 'pin-selected']) {
          m.on('mouseenter', layer, () => (m.getCanvas().style.cursor = 'pointer'));
          m.on('mouseleave', layer, () => (m.getCanvas().style.cursor = ''));
        }
        setReady(true);
        updateBounds();
      });
      m.on('moveend', updateBounds);
    });
    return () => {
      cancelled = true;
      map.current?.remove();
      map.current = null;
    };
  }, []);

  // Pins follow the results.
  useEffect(() => {
    const m = map.current;
    if (!ready || !m) return;
    (m.getSource('items') as GeoJSONSource | undefined)?.setData({
      type: 'FeatureCollection',
      features: items.map((l) => ({
        type: 'Feature',
        id: l.id,
        properties: { id: l.id, label: compactNpr(priceNow(l)) },
        geometry: { type: 'Point', coordinates: [l.area!.lng, l.area!.lat] },
      })),
    });
  }, [items, ready]);

  // Highlight + scroll the list / rail to the selected item.
  useEffect(() => {
    const m = map.current;
    if (ready && m) m.setFilter('pin-selected', ['==', ['get', 'id'], selected ?? '']);
    if (!selected) return;
    for (const root of [rail.current, listRef.current]) {
      const el = root?.querySelector<HTMLElement>(`[data-id="${selected}"]`);
      el?.scrollIntoView({ behavior: 'smooth', block: 'nearest', inline: 'center' });
    }
  }, [selected, ready]);

  // Swiping the phone rail selects the pin in view.
  useEffect(() => {
    const root = rail.current;
    if (!root) return;
    const io = new IntersectionObserver(
      (entries) => {
        for (const e of entries)
          if (e.isIntersecting) setSelected((e.target as HTMLElement).dataset.id ?? null);
      },
      { root, threshold: 0.7 },
    );
    root.querySelectorAll('[data-id]').forEach((el) => io.observe(el));
    return () => io.disconnect();
  }, [items]);

  const locate = useCallback(() => {
    navigator.geolocation.getCurrentPosition(
      (p) => {
        setAroundKtm(false);
        const c = { lat: p.coords.latitude, lng: p.coords.longitude };
        sessionStorage.setItem(
          'pz:nearbyLocation',
          JSON.stringify({ lat: +c.lat.toFixed(3), lng: +c.lng.toFixed(3) }),
        );
        map.current?.flyTo({ center: [c.lng, c.lat], zoom: 13.5 });
        void import('maplibre-gl').then(({ Marker }) => {
          const dot = document.createElement('span');
          dot.className =
            'block size-4 rounded-full border-[3px] border-white bg-map-pin shadow-e2 animate-pulse-ring';
          if (map.current) new Marker({ element: dot }).setLngLat([c.lng, c.lat]).addTo(map.current);
        });
      },
      () => undefined,
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  }, []);

  useEffect(() => {
    if (sessionStorage.getItem('pz:nearbyLocation')) locate();
  }, [locate]);

  const total = results.data?.total ?? 0;
  const status = !results.data
    ? 'Finding items…'
    : total === 0
      ? 'Nothing here · zoom out'
      : `${total} items here${total > items.length ? ` · ${items.length} ${filters.sort === 'nearest' ? 'nearest' : 'shown'}` : ''}`;
  const filterCount =
    (filters.sort !== 'nearest' ? 1 : 0) + (filters.min !== undefined || filters.max !== undefined ? 1 : 0);

  return (
    <div className="relative h-dvh lg:grid lg:h-[calc(100dvh-64px)] lg:grid-cols-[420px_minmax(0,1fr)]">
      {/* Desktop list. */}
      <aside aria-label="Items on the map" className="hidden min-h-0 flex-col border-r border-border lg:flex">
        <div className="space-y-1 border-b border-border p-4">
          <h1 className="text-headline-s">Items near you</h1>
          <p className="text-body-s text-muted" aria-live="polite">
            {status}
          </p>
        </div>
        <ResultList items={items} selected={selected} onHover={setSelected} listRef={listRef} />
      </aside>

      <div className="relative h-full">
        {/* Inline: maplibre-gl.css forces .maplibregl-map to position: relative. */}
        <div ref={container} style={{ position: 'absolute', inset: 0 }} />

        {/* Overlay controls. */}
        <div className="pointer-events-none absolute inset-x-0 top-0 z-10 space-y-2 p-3 pt-[calc(12px+env(safe-area-inset-top))]">
          <div className="pointer-events-auto flex items-center gap-2">
            <IconButton
              label="Back"
              variant="glass"
              className="lg:hidden"
              onClick={() => (history.length > 1 ? router.back() : router.push('/explore'))}
            >
              <ArrowLeft size={20} aria-hidden />
            </IconButton>
            <label className="acrylic flex h-12 min-w-0 flex-1 items-center gap-2 rounded-full border border-border px-4 shadow-e2 lg:max-w-md">
              <Search size={18} className="shrink-0 text-muted" aria-hidden />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search this area"
                aria-label="Search this area"
                className="min-w-0 flex-1 bg-transparent text-body-l outline-none placeholder:text-muted"
              />
              {q && (
                <button type="button" aria-label="Clear" onClick={() => setQ('')} className="text-muted">
                  <X size={16} aria-hidden />
                </button>
              )}
            </label>
            <button
              type="button"
              onClick={() => setSheet(true)}
              aria-label={`Filters${filterCount ? `, ${filterCount} on` : ''}`}
              className="acrylic press relative flex size-12 items-center justify-center rounded-full border border-border shadow-e2"
            >
              <SlidersHorizontal size={19} aria-hidden />
              {filterCount > 0 && (
                <span className="absolute -right-0.5 -top-0.5 flex size-5 items-center justify-center rounded-full bg-accent text-label text-accent-ink">
                  {filterCount}
                </span>
              )}
            </button>
          </div>
          <div className="pointer-events-auto">
            <ChipRow label="Categories" bleed={false}>
              <Chip selected={!category} onClick={() => setCategory(undefined)} className="shadow-e1">
                All
              </Chip>
              {(categories.data ?? []).map((c) => (
                <Chip
                  key={c.slug}
                  selected={category === c.slug}
                  onClick={() => setCategory(category === c.slug ? undefined : c.slug)}
                  className="shadow-e1"
                >
                  {c.name.en}
                </Chip>
              ))}
            </ChipRow>
          </div>
          <div className="flex justify-center">
            <span
              aria-live="polite"
              className="acrylic pointer-events-auto rounded-full border border-border px-3.5 py-1.5 text-label shadow-e1"
            >
              {aroundKtm ? 'Around Kathmandu · ' : ''}
              {status}
            </span>
          </div>
        </div>

        <div className="absolute bottom-[calc(196px+env(safe-area-inset-bottom))] right-3 z-10 flex flex-col gap-2 lg:bottom-8">
          <button
            type="button"
            onClick={locate}
            aria-label="My location"
            className="acrylic press flex size-12 items-center justify-center rounded-full border border-border shadow-e2"
          >
            <LocateFixed size={20} aria-hidden />
          </button>
          <button
            type="button"
            onClick={() => setList(true)}
            aria-label="Show as a list"
            className="acrylic press flex size-12 items-center justify-center rounded-full border border-border shadow-e2 lg:hidden"
          >
            <List size={20} aria-hidden />
          </button>
        </div>

        {/* Phone card rail. */}
        {items.length > 0 && (
          <ul
            ref={rail}
            aria-label="Items on the map"
            className="scrollbar-none absolute inset-x-0 bottom-0 z-10 flex snap-x snap-mandatory gap-3 overflow-x-auto px-4 pb-[calc(16px+env(safe-area-inset-bottom))] lg:hidden"
          >
            {items.map((l) => (
              <li key={l.id} data-id={l.id} className="w-[82%] max-w-sm shrink-0 snap-center">
                <MapCard listing={l} active={selected === l.id} />
              </li>
            ))}
          </ul>
        )}
      </div>

      <Sheet open={list} onClose={() => setList(false)} title={status} placement="bottom">
        <ResultList items={items} selected={selected} onHover={() => undefined} listRef={{ current: null }} />
      </Sheet>

      <Sheet
        open={sheet}
        onClose={() => setSheet(false)}
        title="Filters"
        footer={
          <div className="flex gap-2">
            <Button variant="tonal" className="flex-1" onClick={() => setFilters({ sort: 'nearest' })}>
              Reset
            </Button>
            <Button className="flex-1" onClick={() => setSheet(false)}>
              Show items
            </Button>
          </div>
        }
      >
        <MapFilters value={filters} onChange={setFilters} />
      </Sheet>
    </div>
  );
}

function MapFilters({ value, onChange }: { value: Filters; onChange(f: Filters): void }) {
  const [min, setMin] = useState(value.min?.toString() ?? '');
  const [max, setMax] = useState(value.max?.toString() ?? '');
  const lo = min ? Number(min) : undefined;
  const hi = max ? Number(max) : undefined;
  const error = lo !== undefined && hi !== undefined && lo > hi ? 'Min must be below max' : undefined;
  return (
    <div className="space-y-6">
      <fieldset>
        <legend className="mb-2.5 text-title-s">Sort by</legend>
        <div className="flex flex-wrap gap-2">
          {SORTS.map(([s, label]) => (
            <Chip key={s} selected={value.sort === s} onClick={() => onChange({ ...value, sort: s })}>
              {label}
            </Chip>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="mb-2.5 text-title-s">Price</legend>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((p) => {
            const on = value.min === p.min && value.max === p.max;
            return (
              <Chip
                key={p.label}
                selected={on}
                onClick={() => {
                  onChange({ ...value, min: on ? undefined : p.min, max: on ? undefined : p.max });
                  setMin(on ? '' : (p.min?.toString() ?? ''));
                  setMax(on ? '' : (p.max?.toString() ?? ''));
                }}
              >
                Rs {p.label}
              </Chip>
            );
          })}
        </div>
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Field
            label="Min"
            prefix="Rs"
            inputMode="numeric"
            value={min}
            onChange={(e) => setMin(e.target.value.replace(/\D/g, '').slice(0, 8))}
            onBlur={() => !error && onChange({ ...value, min: lo, max: hi })}
          />
          <Field
            label="Max"
            prefix="Rs"
            inputMode="numeric"
            value={max}
            error={error}
            onChange={(e) => setMax(e.target.value.replace(/\D/g, '').slice(0, 8))}
            onBlur={() => !error && onChange({ ...value, min: lo, max: hi })}
          />
        </div>
      </fieldset>
    </div>
  );
}

function ResultList({
  items,
  selected,
  onHover,
  listRef,
}: {
  items: ListingCard[];
  selected: string | null;
  onHover(id: string | null): void;
  listRef: React.RefObject<HTMLUListElement | null>;
}) {
  if (!items.length)
    return (
      <div className="flex flex-1 flex-col items-center justify-center gap-2 p-8 text-center">
        <MapIcon size={28} className="text-muted" aria-hidden />
        <p className="text-title-s">Nothing in this area</p>
        <p className="text-body-s text-muted">Zoom out or move the map to see more.</p>
      </div>
    );
  return (
    <ul ref={listRef} className="min-h-0 flex-1 space-y-2 overflow-y-auto p-3">
      {items.map((l) => (
        <li key={l.id} data-id={l.id} onMouseEnter={() => onHover(l.id)}>
          <MapCard listing={l} active={selected === l.id} row />
        </li>
      ))}
    </ul>
  );
}

function MapCard({ listing, active, row = false }: { listing: ListingCard; active: boolean; row?: boolean }) {
  return (
    <Link
      href={listingHref(listing)}
      className={clsx(
        'press flex gap-3 rounded-card bg-surface p-2.5 transition-shadow',
        row ? 'shadow-e1' : 'shadow-e3',
        active && 'ring-2 ring-accent',
      )}
    >
      <span className="relative size-20 shrink-0 overflow-hidden rounded-photo bg-surface-2">
        <Img src={listing.cover ?? listing.media?.poster} alt="" fill sizes="80px" className="object-cover" />
      </span>
      <span className="min-w-0 flex-1 py-0.5">
        <Price listing={listing} size="md" />
        <span className="line-clamp-1 text-body-m">{listing.title}</span>
        <span className="block truncate text-body-s text-muted">
          @{listing.seller.handle}
          {listing.distanceKm !== undefined
            ? ` · ${listing.distanceKm} km`
            : listing.city
              ? ` · ${listing.city}`
              : ''}
        </span>
        <span className="block text-body-s text-muted">{formatNpr(listing.totalFromPaisa)} delivered</span>
      </span>
    </Link>
  );
}
