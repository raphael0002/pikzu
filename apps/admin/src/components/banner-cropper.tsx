'use client';

import { useEffect, useRef, useState, type PointerEvent } from 'react';
import { Button } from './kit';
import { Slider } from '@/components/ui/slider';

/** Output size per placement; the web and the app show banners at exactly these ratios. */
export const BANNER_SPECS: Record<string, { label: string; w: number; h: number; ratio: string }> = {
  explore: { label: 'Explore hero', w: 1600, h: 700, ratio: '16:7' },
  grid: { label: 'Grid tile', w: 1080, h: 1350, ratio: '4:5' },
  search: { label: 'Search, first row', w: 1080, h: 1350, ratio: '4:5' },
  category: { label: 'Category header', w: 1500, h: 500, ratio: '3:1' },
  /** Not a banner placement: the full-width image of an announcement card (portrait poster). */
  announcement: { label: 'Announcement image', w: 1080, h: 1350, ratio: '4:5' },
};

const FRAME_W = 560;

/**
 * Fixed-ratio crop: drag the photo to position it, zoom with the slider (or wheel), then
 * export exactly spec.w × spec.h. The frame shows precisely what the app will show.
 */
export function BannerCropper({
  file,
  placement,
  busy,
  onCancel,
  onDone,
}: {
  file: File;
  placement: string;
  busy: boolean;
  onCancel(): void;
  onDone(cropped: File): void;
}) {
  const spec = BANNER_SPECS[placement] ?? BANNER_SPECS.explore!;
  const frameH = Math.round((FRAME_W * spec.h) / spec.w);
  const [img, setImg] = useState<{ el: HTMLImageElement; url: string } | null>(null);
  const [zoom, setZoom] = useState(1);
  // Pan as a 0..1 fraction of the free space, so it survives zoom and placement changes.
  const [pan, setPan] = useState({ fx: 0.5, fy: 0.5 });
  const drag = useRef<{ x: number; y: number; fx: number; fy: number } | null>(null);

  useEffect(() => {
    const url = URL.createObjectURL(file);
    const el = new Image();
    el.onload = () => setImg({ el, url });
    el.src = url;
    setZoom(1);
    setPan({ fx: 0.5, fy: 0.5 });
    return () => URL.revokeObjectURL(url);
  }, [file]);

  // Scale that makes the photo just cover the frame; zoom multiplies it.
  const nw = img?.el.naturalWidth ?? FRAME_W;
  const nh = img?.el.naturalHeight ?? frameH;
  const s = Math.max(FRAME_W / nw, frameH / nh) * zoom;
  const dw = nw * s;
  const dh = nh * s;
  const x = -(dw - FRAME_W) * pan.fx;
  const y = -(dh - frameH) * pan.fy;
  const clamp01 = (v: number) => Math.min(1, Math.max(0, v));

  const onDown = (e: PointerEvent<HTMLDivElement>) => {
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { x: e.clientX, y: e.clientY, fx: pan.fx, fy: pan.fy };
  };
  const onMove = (e: PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d) return;
    setPan({
      fx: dw > FRAME_W ? clamp01(d.fx - (e.clientX - d.x) / (dw - FRAME_W)) : 0.5,
      fy: dh > frameH ? clamp01(d.fy - (e.clientY - d.y) / (dh - frameH)) : 0.5,
    });
  };

  const exportCrop = async () => {
    if (!img) return;
    const canvas = document.createElement('canvas');
    canvas.width = spec.w;
    canvas.height = spec.h;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(img.el, -x / s, -y / s, FRAME_W / s, frameH / s, 0, 0, spec.w, spec.h);
    const blob = await new Promise<Blob | null>((r) => canvas.toBlob(r, 'image/webp', 0.9));
    if (blob) onDone(new File([blob], `banner-${placement}.webp`, { type: 'image/webp' }));
  };

  // Source pixels behind the frame: below the output size the banner will look soft.
  const small = img && FRAME_W / s < spec.w * 0.9;

  return (
    <div className="space-y-3">
      <p className="text-sm text-muted-foreground">
        {spec.label}: {spec.ratio}, saved at {spec.w} × {spec.h} px. Drag to position, zoom to fit.
      </p>
      <div
        role="img"
        aria-label="Crop preview"
        onPointerDown={onDown}
        onPointerMove={onMove}
        onPointerUp={() => (drag.current = null)}
        onPointerCancel={() => (drag.current = null)}
        onWheel={(e) => setZoom((z) => Math.min(4, Math.max(1, z - e.deltaY / 800)))}
        className="relative max-w-full cursor-grab touch-none select-none overflow-hidden rounded-card bg-bg active:cursor-grabbing"
        style={{ width: FRAME_W, height: frameH }}
      >
        {img && (
          <img
            src={img.url}
            alt=""
            draggable={false}
            className="pointer-events-none absolute max-w-none"
            style={{ left: x, top: y, width: dw, height: dh }}
          />
        )}
        <div className="pointer-events-none absolute inset-0 rounded-card ring-2 ring-inset ring-white/70" />
      </div>
      <label className="flex items-center gap-3 text-sm">
        Zoom
        <Slider
          aria-label="Zoom"
          min={1}
          max={4}
          step={0.01}
          value={[zoom]}
          onValueChange={([z]) => setZoom(z ?? 1)}
          className="flex-1"
        />
      </label>
      {small && (
        <p className="text-sm text-danger">
          The photo has fewer pixels than {spec.w} × {spec.h} at this zoom, so the banner may look soft.
        </p>
      )}
      <div className="flex gap-2">
        <Button type="button" disabled={!img || busy} onClick={() => void exportCrop()}>
          {busy ? 'Uploading…' : 'Use this crop'}
        </Button>
        <Button type="button" variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
      </div>
    </div>
  );
}
