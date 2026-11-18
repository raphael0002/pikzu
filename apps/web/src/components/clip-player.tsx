'use client';

import { decode } from 'blurhash';
import { Volume2, VolumeX } from 'lucide-react';
import { useEffect, useMemo, useRef, useState } from 'react';
import { usePlayback } from '@/app/providers';
import { currentNetwork, pickRendition } from '@/lib/media';
import type { ListingCard } from '@/lib/types';

function useBlurhash(hash: string | null | undefined): string | undefined {
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!hash) return;
    const pixels = decode(hash, 32, 57);
    const canvas = document.createElement('canvas');
    canvas.width = 32;
    canvas.height = 57;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    const image = ctx.createImageData(32, 57);
    image.data.set(pixels);
    ctx.putImageData(image, 0, 0);
    setUrl(canvas.toDataURL());
  }, [hash]);
  return url;
}

/**
 * One clip. `mode`: play (visible), preload (next two: fetch the start), poster (far away:
 * no <video> at all, which keeps memory and data low on budget phones).
 */
export function ClipPlayer({
  listing,
  mode,
  onWatched,
}: {
  listing: ListingCard;
  mode: 'play' | 'preload' | 'poster';
  onWatched?: (watchedMs: number, completed: boolean) => void;
}) {
  const { dataSaver, hd, muted, setMuted } = usePlayback();
  const video = useRef<HTMLVideoElement>(null);
  const placeholder = useBlurhash(listing.media?.blurhash);
  const src = useMemo(
    () =>
      listing.media ? pickRendition(listing.media, { dataSaver, hd, connection: currentNetwork() }) : null,
    [listing.media, dataSaver, hd],
  );
  const startedAt = useRef<number | null>(null);
  const completed = useRef(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    if (mode === 'play') {
      // Data saver: don't autoplay; the user taps to start.
      if (!dataSaver) void el.play().catch(() => undefined);
      startedAt.current = performance.now();
      completed.current = false;
    } else {
      el.pause();
      if (startedAt.current !== null) {
        onWatched?.(Math.round(performance.now() - startedAt.current), completed.current);
        startedAt.current = null;
      }
    }
  }, [mode, dataSaver, onWatched]);

  const poster = listing.media?.poster ?? undefined;
  return (
    <div
      className="relative h-full w-full overflow-hidden bg-surface"
      style={placeholder ? { backgroundImage: `url(${placeholder})`, backgroundSize: 'cover' } : undefined}
    >
      {mode === 'poster' || !src ? (
        poster && <img src={poster} alt="" className="h-full w-full object-cover" loading="lazy" />
      ) : (
        <video
          ref={video}
          src={src}
          poster={poster}
          className="h-full w-full object-cover"
          playsInline
          loop
          muted={muted}
          preload={mode === 'play' ? 'auto' : 'metadata'}
          onEnded={() => (completed.current = true)}
          onTimeUpdate={(e) => {
            const el = e.currentTarget;
            if (el.duration && el.currentTime / el.duration > 0.9) completed.current = true;
          }}
          onClick={(e) => {
            const el = e.currentTarget;
            if (el.paused) void el.play();
            else setMuted(!muted);
          }}
          aria-label={`Proof video for ${listing.title}`}
        />
      )}
      {mode === 'play' && src && (
        <button
          type="button"
          onClick={() => setMuted(!muted)}
          className="tap absolute right-3 top-3 flex items-center justify-center rounded-full bg-scrim text-text"
          aria-label={muted ? 'Turn sound on' : 'Mute'}
        >
          {muted ? <VolumeX size={20} /> : <Volume2 size={20} />}
        </button>
      )}
    </div>
  );
}
