import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';

/** Social share cards (§6.17, §9): 1200×630, dark brand surface, prism glow, up to 3 photos. */

export const OG_SIZE = { width: 1200, height: 630 };

const C = {
  bg: '#0C0C0E',
  surface: '#151518',
  text: '#F3F3F5',
  muted: '#A3A3AD',
  accent: '#FFC929',
  ink: '#141416',
  lilac: '#B9A7FF',
  pink: '#FFB3D9',
  sky: '#9FD3FF',
};

// Rethink Sans (OFL), the UI font; satori needs TTF files rather than next/font.
const fonts = Promise.all(
  ([500, 800] as const).map(async (weight) => ({
    name: 'Rethink Sans',
    weight,
    style: 'normal' as const,
    data: await readFile(join(process.cwd(), `assets/og/RethinkSans-${weight}.ttf`)),
  })),
);

const API_ORIGIN = process.env.API_ORIGIN ?? 'http://localhost:4000';

/** Public API data for a card: no cookies, so cards are cacheable and never personalised. */
export async function ogApi<T>(path: string): Promise<T | null> {
  const res = await fetch(`${API_ORIGIN}/v1${path}`, { next: { revalidate: 3600 } }).catch(() => null);
  return res?.ok ? ((await res.json()) as T) : null;
}

/** Satori reads JPEG/PNG only: Cloudinary converts; other sources are skipped. */
const jpg = (src: string | null | undefined, w: number, h: number) =>
  src && src.includes('res.cloudinary.com/') && src.includes('/upload/')
    ? src.replace('/upload/', `/upload/f_jpg,q_80,w_${w},h_${h},c_fill,g_auto/`)
    : null;

const WORDMARK = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 256" width="512" height="256" role="img" aria-label="Pikzu logo"><path fill="#FFFFFF" d="M5 70 H35 V230 H5 Z"/><path fill="#FFFFFF" d="M127 70 H157 V170 H127 Z"/><path fill="#FFFFFF" d="M179 14 H209 V170 H179 Z"/><path fill="#FFFFFF" d="M238 70 H280.43 L209 141.43 V99 Z"/><path fill="#FFFFFF" d="M240 170 H282.43 L219.215 106.785 L198 128 Z"/><path fill="#FFFFFF" d="M304.43 70 H384.43 V100 H304.43 Z"/><path fill="#FFFFFF" d="M304.43 140 H384.43 V170 H304.43 Z"/><path fill="#FFFFFF" d="M346.43 98 H386.43 L342.43 142 H302.43 Z"/><path fill="#FFFFFF" d="M406.43 70 H436.43 V121.5 H406.43 Z"/><path fill="#FFFFFF" d="M476.43 70 H506.43 V170 H476.43 Z"/><path fill="#FFFFFF" d="M436.43 119 L436.43 120 A20 20 0 0 0 476.43 120 L476.43 119 L506.43 119 L506.43 120 A50 50 0 0 1 406.43 120 L406.43 119 Z"/><path fill="#FFFFFF" fill-rule="evenodd" d="M5 120 A50 50 0 1 1 105 120 A50 50 0 1 1 5 120 Z M35 120 A20 20 0 1 0 75 120 A20 20 0 1 0 35 120 Z"/><path fill="#FF6A1A" d="M157 22 H127 A30 30 0 0 0 157 52 Z"/></svg>',
)}`;
const LOGO = `data:image/svg+xml;utf8,${encodeURIComponent(
  '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024" width="1024" height="1024"><rect width="1024" height="1024" rx="230.4" fill="#0B0B0D"/><g transform="translate(126.49 126.49) scale(3.01176)"><path fill="#FFFFFF" fill-rule="evenodd" d="M64 40 A14 14 0 0 1 78 26 H128 A64 64 0 0 1 128 154 H64 Z M123.91 67.33 L155.68 85.67 A5 5 0 0 1 155.68 94.33 L123.91 112.67 A5 5 0 0 1 116.41 108.34 L116.41 71.66 A5 5 0 0 1 123.91 67.33 Z"/><path fill="#FF6A1A" d="M128 166 H64 A64 64 0 0 0 128 230 Z"/></g></svg>',
)}`;

export async function ogCard({
  eyebrow,
  title,
  subtitle,
  photos = [],
  avatar,
  stats = [],
}: {
  eyebrow?: string;
  title: string;
  subtitle?: string;
  photos?: (string | null | undefined)[];
  avatar?: string | null;
  stats?: string[];
}) {
  const pics = photos
    .map((p) => jpg(p, 300, 400))
    .filter((p): p is string => Boolean(p))
    .slice(0, 3);
  const face = jpg(avatar, 160, 160);
  return new ImageResponse(
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: C.bg,
        color: C.text,
        fontFamily: 'Rethink Sans',
        fontWeight: 500,
        backgroundImage: `radial-gradient(circle at 88% 8%, ${C.lilac}66, ${C.pink}33 28%, ${C.sky}1A 46%, transparent 62%)`,
      }}
    >
      <div
        style={{
          display: 'flex',
          flexDirection: 'column',
          justifyContent: 'space-between',
          padding: '64px 0 64px 72px',
          width: pics.length ? 640 : 1056,
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <img src={LOGO} width={56} height={56} alt="" />
          <img src={WORDMARK} width={100} height={50} alt="" />
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
          {eyebrow && (
            <span
              style={{
                display: 'flex',
                alignSelf: 'flex-start',
                background: C.accent,
                color: C.ink,
                fontSize: 24,
                fontWeight: 700,
                padding: '8px 18px',
                borderRadius: 999,
              }}
            >
              {eyebrow}
            </span>
          )}
          <div style={{ display: 'flex', alignItems: 'center', gap: 22 }}>
            {face && (
              <img
                src={face}
                width={96}
                height={96}
                alt=""
                style={{ borderRadius: 9999, border: `4px solid ${C.lilac}` }}
              />
            )}
            <span
              style={{
                fontSize: title.length > 28 ? 58 : 72,
                fontWeight: 800,
                lineHeight: 1.05,
                letterSpacing: -2,
              }}
            >
              {title}
            </span>
          </div>
          {subtitle && (
            <span style={{ fontSize: 30, color: C.muted, lineHeight: 1.3, maxWidth: 560 }}>{subtitle}</span>
          )}
        </div>
        <div style={{ display: 'flex', gap: 14 }}>
          {stats.map((s) => (
            <span
              key={s}
              style={{
                display: 'flex',
                fontSize: 24,
                padding: '10px 20px',
                borderRadius: 999,
                background: C.surface,
                border: '2px solid #2E2E35',
              }}
            >
              {s}
            </span>
          ))}
        </div>
      </div>
      {pics.length > 0 && (
        <div style={{ display: 'flex', position: 'relative', width: 560, height: 630 }}>
          {[0, 2, 1]
            .map((i) => pics[i])
            .map((src, k) => {
              if (!src) return null;
              const i = [0, 2, 1][k]!;
              return (
                <img
                  key={src}
                  src={src}
                  width={240}
                  height={320}
                  alt=""
                  style={{
                    position: 'absolute',
                    left: [40, 170, 300][i],
                    top: [170, 120, 170][i],
                    borderRadius: 28,
                    border: `6px solid ${C.surface}`,
                    transform: `rotate(${[-8, 0, 8][i]}deg)`,
                    boxShadow: '0 24px 60px rgba(0,0,0,0.5)',
                  }}
                />
              );
            })}
        </div>
      )}
    </div>,
    { ...OG_SIZE, fonts: await fonts },
  );
}
