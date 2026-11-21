'use client';

import clsx from 'clsx';
import { ChevronLeft, ChevronRight, X } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Img } from '../ui/img';

/**
 * Full-screen photo viewer (Photos.kt): counter, thumbnails, arrows / keyboard, click to zoom
 * 2.5× at the pointer, drag to pan while zoomed, swipe sideways to page, swipe down to close.
 */
export function PhotoViewer({
  images,
  title,
  start = 0,
  onClose,
}: {
  images: string[];
  title: string;
  start?: number;
  onClose(): void;
}) {
  const [i, setI] = useState(start);
  const [zoom, setZoom] = useState<{ x: number; y: number } | null>(null);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [dy, setDy] = useState(0);
  const [dragging, setDragging] = useState(false);
  const dialog = useRef<HTMLDialogElement>(null);
  const drag = useRef<{ x: number; y: number; px: number; py: number; moved: boolean } | null>(null);

  useEffect(() => {
    dialog.current?.showModal();
    const prev = document.documentElement.style.overflow;
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.documentElement.style.overflow = prev;
    };
  }, []);

  const go = (d: number) => {
    setI((n) => (n + d + images.length) % images.length);
    setZoom(null);
    setPan({ x: 0, y: 0 });
  };

  return (
    <dialog
      ref={dialog}
      aria-label={`${title} photos`}
      onCancel={(e) => {
        e.preventDefault();
        onClose();
      }}
      onKeyDown={(e) => {
        if (e.key === 'ArrowRight') go(1);
        if (e.key === 'ArrowLeft') go(-1);
      }}
      className="force-dark fixed inset-0 m-0 h-dvh max-h-none w-screen max-w-none bg-black p-0 text-white backdrop:bg-black"
      style={{ opacity: 1 - Math.min(dy, 300) / 400 }}
    >
      <div className="flex h-full flex-col">
        <header className="flex items-center justify-between px-3 py-2">
          <span className="text-title-s tabular-nums">
            {i + 1} / {images.length}
          </span>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="press flex size-11 items-center justify-center rounded-full hover:bg-white/10"
          >
            <X size={22} aria-hidden />
          </button>
        </header>
        <div
          className="relative min-h-0 flex-1 touch-none overflow-hidden"
          onPointerDown={(e) => {
            drag.current = { x: e.clientX, y: e.clientY, px: pan.x, py: pan.y, moved: false };
            setDragging(true);
            e.currentTarget.setPointerCapture(e.pointerId);
          }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d) return;
            const mx = e.clientX - d.x;
            const my = e.clientY - d.y;
            if (Math.hypot(mx, my) > 6) d.moved = true;
            if (zoom) setPan({ x: d.px + mx, y: d.py + my });
            else setDy(Math.max(0, my));
          }}
          onPointerUp={(e) => {
            const d = drag.current;
            drag.current = null;
            setDragging(false);
            if (!d) return;
            if (!zoom && dy > 120) return onClose();
            setDy(0);
            if (!zoom && d.moved && Math.abs(e.clientX - d.x) > 60) return go(e.clientX < d.x ? 1 : -1);
            if (!d.moved) {
              const box = e.currentTarget.getBoundingClientRect();
              setZoom(
                zoom
                  ? null
                  : {
                      x: ((e.clientX - box.left) / box.width) * 100,
                      y: ((e.clientY - box.top) / box.height) * 100,
                    },
              );
              setPan({ x: 0, y: 0 });
            }
          }}
        >
          <div
            className="absolute inset-0 ease-enter"
            style={{
              transform: zoom ? `translate(${pan.x}px, ${pan.y}px) scale(2.5)` : `translateY(${dy}px)`,
              transformOrigin: zoom ? `${zoom.x}% ${zoom.y}%` : 'center',
              cursor: zoom ? 'grab' : 'zoom-in',
              transition: dragging ? 'none' : 'transform 300ms var(--pz-ease-enter)',
            }}
          >
            <Img
              key={images[i]}
              src={images[i]}
              alt={`${title}, photo ${i + 1}`}
              fill
              sizes="100vw"
              className="object-contain"
              priority
            />
          </div>
          {images.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => go(-1)}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label="Previous photo"
                className="press absolute left-3 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 hover:bg-white/20 sm:flex"
              >
                <ChevronLeft size={24} aria-hidden />
              </button>
              <button
                type="button"
                onClick={() => go(1)}
                onPointerDown={(e) => e.stopPropagation()}
                aria-label="Next photo"
                className="press absolute right-3 top-1/2 hidden size-12 -translate-y-1/2 items-center justify-center rounded-full bg-white/12 hover:bg-white/20 sm:flex"
              >
                <ChevronRight size={24} aria-hidden />
              </button>
            </>
          )}
        </div>
        {images.length > 1 && (
          <div className="scrollbar-none flex justify-center gap-2 overflow-x-auto p-3">
            {images.map((src, n) => (
              <button
                key={src}
                type="button"
                onClick={() => go(n - i)}
                aria-label={`Photo ${n + 1}`}
                aria-current={n === i}
                className={clsx(
                  'press relative size-14 shrink-0 overflow-hidden rounded-md ring-2',
                  n === i ? 'ring-accent' : 'opacity-60 ring-transparent',
                )}
              >
                <Img src={src} alt="" fill sizes="56px" className="object-cover" />
              </button>
            ))}
          </div>
        )}
      </div>
    </dialog>
  );
}
