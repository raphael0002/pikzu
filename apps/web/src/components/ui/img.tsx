'use client';

import { decode } from 'blurhash';
import clsx from 'clsx';
import { ImageOff } from 'lucide-react';
import Image, { type ImageProps } from 'next/image';
import { useEffect, useState } from 'react';
import { isCloudinary } from '@/lib/image-loader';

const cache = new Map<string, string>();

/** Decodes a blurhash into a tiny data URL once per hash (client only). */
export function useBlurhash(hash: string | null | undefined, w = 24, h = 32): string | undefined {
  const [url, setUrl] = useState(() => (hash ? cache.get(hash) : undefined));
  useEffect(() => {
    if (!hash) return;
    const hit = cache.get(hash);
    if (hit) return setUrl(hit);
    try {
      const canvas = document.createElement('canvas');
      canvas.width = w;
      canvas.height = h;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const data = ctx.createImageData(w, h);
      data.data.set(decode(hash, w, h));
      ctx.putImageData(data, 0, 0);
      const out = canvas.toDataURL();
      cache.set(hash, out);
      setUrl(out);
    } catch {
      // A malformed hash just means no placeholder.
    }
  }, [hash, w, h]);
  return url;
}

/**
 * next/image everywhere. Cloudinary photos go through the f_auto loader; R2 posters are
 * already WebP renditions, so they skip optimisation. A blurhash paints underneath while
 * loading, and the image fades in when decoded.
 */
export function Img({
  src,
  alt,
  blurhash,
  className,
  style,
  ...props
}: Omit<ImageProps, 'src'> & { src: string | null | undefined; blurhash?: string | null }) {
  const placeholder = useBlurhash(blurhash);
  const [loaded, setLoaded] = useState(false);
  if (!src) {
    // No photo yet (e.g. a photo-only listing in a chat row): a quiet tinted placeholder.
    return (
      <span
        aria-hidden
        className={clsx(
          'flex items-center justify-center bg-surface-2 text-muted',
          props.fill && 'absolute inset-0',
          className,
        )}
        style={style}
      >
        <ImageOff size={18} strokeWidth={1.5} />
      </span>
    );
  }
  return (
    <Image
      {...props}
      src={src}
      alt={alt}
      unoptimized={!isCloudinary(src)}
      onLoad={() => setLoaded(true)}
      className={clsx(
        'transition-opacity duration-[210ms] ease-enter',
        loaded ? 'opacity-100' : 'opacity-0',
        className,
      )}
      style={{
        ...style,
        ...(placeholder && !loaded
          ? { backgroundImage: `url(${placeholder})`, backgroundSize: 'cover', opacity: 1 }
          : {}),
      }}
    />
  );
}
