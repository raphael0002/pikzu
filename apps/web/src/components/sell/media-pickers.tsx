'use client';

import { NEPAL_PROVINCES, placesIn, provinceOf } from '@pikzu/contracts';
import clsx from 'clsx';
import {
  AlertCircle,
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Film,
  ImagePlus,
  RotateCw,
  Video,
  X,
} from 'lucide-react';
import { useRef, useState } from 'react';
import { errorMessage } from '@/lib/api';
import { checkClip } from '@/lib/clip-upload';
import { cropImage } from '@/lib/image-crop';
import { MAX_PHOTOS } from '@/lib/sell';
import { uploadImage } from '@/lib/upload';
import { Select } from '../ui';

export interface PhotoItem {
  key: string;
  url?: string;
  preview: string;
  state: 'uploading' | 'done' | 'failed';
  file?: File;
}

/**
 * Up to 8 photos: each is centre-cropped to 4:5 WebP in the browser and uploaded at once; the
 * first is the cover. Drag (or the arrow buttons) to reorder, retry failed ones, remove any.
 */
export function PhotoGrid({
  items,
  onChange,
}: {
  items: PhotoItem[];
  onChange(next: PhotoItem[] | ((p: PhotoItem[]) => PhotoItem[])): void;
}) {
  const input = useRef<HTMLInputElement>(null);
  const [drag, setDrag] = useState<number | null>(null);

  const upload = async (item: PhotoItem) => {
    try {
      const url = await uploadImage(item.file!, 'listing');
      onChange((all) => all.map((p) => (p.key === item.key ? { ...p, url, state: 'done' } : p)));
    } catch {
      onChange((all) => all.map((p) => (p.key === item.key ? { ...p, state: 'failed' } : p)));
    }
  };
  const add = async (files: FileList | null) => {
    if (!files) return;
    const room = MAX_PHOTOS - items.length;
    const picked = [...files].filter((f) => f.type.startsWith('image/')).slice(0, room);
    const prepared = await Promise.all(
      picked.map(async (f) => {
        const cropped = await cropImage(f, 4 / 5, 1440, 'photo.webp');
        return {
          key: crypto.randomUUID(),
          preview: URL.createObjectURL(cropped),
          state: 'uploading' as const,
          file: cropped,
        };
      }),
    );
    onChange((all) => [...all, ...prepared]);
    prepared.forEach((p) => void upload(p));
  };
  const move = (from: number, to: number) =>
    onChange((all) => {
      if (to < 0 || to >= all.length) return all;
      const next = [...all];
      const [x] = next.splice(from, 1);
      next.splice(to, 0, x!);
      return next;
    });

  return (
    <div className="space-y-2">
      <ul className="grid grid-cols-3 gap-2.5 sm:grid-cols-4">
        {items.map((p, i) => (
          <li
            key={p.key}
            draggable
            onDragStart={() => setDrag(i)}
            onDragOver={(e) => e.preventDefault()}
            onDrop={() => {
              if (drag !== null) move(drag, i);
              setDrag(null);
            }}
            className={clsx(
              'group relative aspect-[4/5] cursor-grab overflow-hidden rounded-photo bg-surface-2 animate-scale-in',
              drag === i && 'opacity-50',
            )}
          >
            <span
              className="absolute inset-0 bg-cover bg-center"
              style={{ backgroundImage: `url(${p.url ?? p.preview})` }}
              aria-hidden
            />
            {p.state === 'uploading' && <span className="skeleton absolute inset-0 opacity-50" />}
            {p.state === 'failed' && (
              <button
                type="button"
                onClick={() => {
                  onChange((all) => all.map((x) => (x.key === p.key ? { ...x, state: 'uploading' } : x)));
                  void upload(p);
                }}
                className="absolute inset-0 flex flex-col items-center justify-center gap-1 bg-black/55 text-label text-white"
              >
                <RotateCw size={18} aria-hidden /> Retry
              </button>
            )}
            {i === 0 && (
              <span className="absolute left-1.5 top-1.5 rounded-full bg-accent px-2 text-label text-accent-ink">
                Cover
              </span>
            )}
            <button
              type="button"
              aria-label="Remove photo"
              onClick={() => onChange((all) => all.filter((x) => x.key !== p.key))}
              className="glass press absolute right-1.5 top-1.5 flex size-7 items-center justify-center rounded-full"
            >
              <X size={14} aria-hidden />
            </button>
            <span className="absolute inset-x-1.5 bottom-1.5 flex justify-between opacity-0 transition-opacity focus-within:opacity-100 group-hover:opacity-100">
              <button
                type="button"
                aria-label="Move earlier"
                disabled={i === 0}
                onClick={() => move(i, i - 1)}
                className="glass press flex size-7 items-center justify-center rounded-full disabled:opacity-30"
              >
                <ArrowLeft size={14} aria-hidden />
              </button>
              <button
                type="button"
                aria-label="Move later"
                disabled={i === items.length - 1}
                onClick={() => move(i, i + 1)}
                className="glass press flex size-7 items-center justify-center rounded-full disabled:opacity-30"
              >
                <ArrowRight size={14} aria-hidden />
              </button>
            </span>
          </li>
        ))}
        {items.length < MAX_PHOTOS && (
          <li>
            <button
              type="button"
              onClick={() => input.current?.click()}
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                void add(e.dataTransfer.files);
              }}
              className="press flex aspect-[4/5] w-full flex-col items-center justify-center gap-1.5 rounded-photo border-2 border-dashed border-border-strong/60 text-body-s text-muted hover:border-border-strong hover:text-text"
            >
              <ImagePlus size={22} aria-hidden />
              Add photos
              <span className="text-label font-normal">
                {items.length}/{MAX_PHOTOS}
              </span>
            </button>
          </li>
        )}
      </ul>
      <input
        ref={input}
        type="file"
        accept="image/*"
        multiple
        className="hidden"
        onChange={(e) => {
          void add(e.target.files);
          e.target.value = '';
        }}
      />
      <p className="text-body-s text-muted">
        Photos are cropped to 4:5. Drag to reorder; the first one is the cover.
      </p>
    </div>
  );
}

export interface ClipState {
  file?: File;
  preview?: string;
  durationSec?: number;
  progress: number;
  assetId?: string;
  error?: string;
  uploading: boolean;
}

/** Proof video from the device, checked in the browser, uploading with a progress ring. */
export function VideoPicker({
  clip,
  onPick,
  onRemove,
  minSec,
  maxSec,
  prompts,
}: {
  clip: ClipState;
  onPick(file: File, durationSec: number): void;
  onRemove(): void;
  minSec: number;
  maxSec: number;
  prompts: string[];
}) {
  const input = useRef<HTMLInputElement>(null);
  const [error, setError] = useState<string>();
  const pick = async (f?: File) => {
    setError(undefined);
    if (!f) return;
    try {
      const meta = await checkClip(f, minSec, maxSec);
      onPick(f, meta.durationSec);
    } catch (e) {
      setError(errorMessage(e));
    }
  };
  const r = 26;
  const c = 2 * Math.PI * r;
  return (
    <div className="space-y-3">
      {clip.file ? (
        <div className="flex items-center gap-4 rounded-card bg-surface p-3 shadow-e1">
          <span className="relative aspect-[9/16] w-20 shrink-0 overflow-hidden rounded-photo bg-black">
            {clip.preview && (
              <video
                src={clip.preview}
                muted
                playsInline
                loop
                autoPlay
                className="h-full w-full object-cover"
                aria-hidden
              />
            )}
          </span>
          <div className="min-w-0 flex-1 space-y-1">
            <p className="truncate text-title-s">{clip.file.name}</p>
            <p className="text-body-s text-muted tabular-nums">
              {clip.durationSec ? `${Math.round(clip.durationSec)} s · ` : ''}
              {(clip.file.size / 1024 / 1024).toFixed(1)} MB
            </p>
            {clip.error ? (
              <p className="flex items-center gap-1 text-body-s text-danger">
                <AlertCircle size={14} aria-hidden /> {clip.error}
              </p>
            ) : clip.assetId ? (
              <p className="flex items-center gap-1 text-body-s text-protected">
                <CheckCircle2 size={14} aria-hidden /> Uploaded
              </p>
            ) : (
              <p className="text-body-s text-muted">Uploading… you can keep filling in the rest.</p>
            )}
          </div>
          <span
            className="relative flex size-16 items-center justify-center"
            role="progressbar"
            aria-valuenow={Math.round(clip.progress * 100)}
            aria-valuemin={0}
            aria-valuemax={100}
            aria-label="Upload progress"
          >
            <svg viewBox="0 0 64 64" className="size-16 -rotate-90">
              <circle cx="32" cy="32" r={r} className="fill-none stroke-surface-3" strokeWidth="5" />
              <circle
                cx="32"
                cy="32"
                r={r}
                className={clsx(
                  'fill-none transition-[stroke-dashoffset] duration-300',
                  clip.error ? 'stroke-danger' : 'stroke-accent',
                )}
                strokeWidth="5"
                strokeLinecap="round"
                strokeDasharray={c}
                strokeDashoffset={c * (1 - clip.progress)}
              />
            </svg>
            <span className="absolute text-label tabular-nums">{Math.round(clip.progress * 100)}%</span>
          </span>
          <button
            type="button"
            aria-label="Remove video"
            onClick={onRemove}
            className="press flex size-10 items-center justify-center rounded-full hover:bg-surface-2"
          >
            <X size={18} aria-hidden />
          </button>
        </div>
      ) : (
        <button
          type="button"
          onClick={() => input.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={(e) => {
            e.preventDefault();
            void pick(e.dataTransfer.files[0]);
          }}
          className="press flex w-full flex-col items-center gap-2 rounded-card border-2 border-dashed border-border-strong/60 bg-surface p-8 text-center hover:border-accent"
        >
          <span className="cookie flex size-14 items-center justify-center bg-accent text-ink">
            <Video size={24} aria-hidden />
          </span>
          <span className="text-title-m">Add your proof video</span>
          <span className="text-body-s text-muted">
            Portrait, {minSec}–{maxSec} seconds, MP4 or MOV, up to 60 MB
          </span>
        </button>
      )}
      {error && (
        <p role="alert" className="text-body-s text-danger">
          {error}
        </p>
      )}
      {prompts.length > 0 && (
        <div className="rounded-2xl bg-surface-2 p-4">
          <p className="mb-2 flex items-center gap-1.5 text-title-s">
            <Film size={16} aria-hidden /> What to show
          </p>
          <ul className="list-inside list-disc space-y-1 text-body-s text-muted">
            {prompts.map((p) => (
              <li key={p}>{p}</li>
            ))}
          </ul>
        </div>
      )}
      <input
        ref={input}
        type="file"
        accept="video/mp4,video/quicktime"
        className="hidden"
        onChange={(e) => {
          void pick(e.target.files?.[0]);
          e.target.value = '';
        }}
      />
    </div>
  );
}

/** Province → city/district picker with Nepal's 7 provinces and 77 districts (shared data). */
export function PlacePicker({
  value,
  onChange,
  error,
}: {
  value: string;
  onChange(city: string): void;
  error?: string;
}) {
  const [province, setProvince] = useState(() => provinceOf(value) ?? 'Bagmati');
  return (
    <div className="grid gap-3 sm:grid-cols-2">
      <Select
        label="Province"
        value={province}
        onChange={(e) => {
          setProvince(e.target.value);
          onChange('');
        }}
      >
        {NEPAL_PROVINCES.map((p) => (
          <option key={p.name} value={p.name}>
            {p.name}
          </option>
        ))}
      </Select>
      <Select label="City or district" value={value} onChange={(e) => onChange(e.target.value)} error={error}>
        <option value="">Choose…</option>
        {placesIn(province).map((c) => (
          <option key={c} value={c}>
            {c}
          </option>
        ))}
      </Select>
    </div>
  );
}
