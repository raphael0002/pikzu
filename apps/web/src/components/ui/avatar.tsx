import clsx from 'clsx';
import { Img } from './img';

const TINTS = ['bg-lilac', 'bg-pink', 'bg-sky', 'bg-accent'] as const;

function initials(name: string) {
  const parts = name
    .replace(/^@/, '')
    .split(/[\s_.-]+/)
    .filter(Boolean);
  return ((parts[0]?.[0] ?? '?') + (parts[1]?.[0] ?? '')).toUpperCase();
}

/**
 * Cookie-shaped avatar (Android Avatar): photo or initials on a prism tint; `ring` adds the
 * prism ring used on shops. Initials pick a stable tint from the name.
 */
export function Avatar({
  name,
  src,
  size = 40,
  ring = false,
  shape = 'cookie',
  className,
}: {
  name: string;
  src?: string | null;
  size?: number;
  ring?: boolean;
  shape?: 'cookie' | 'circle';
  className?: string;
}) {
  const tint = TINTS[[...name].reduce((a, c) => a + c.charCodeAt(0), 0) % TINTS.length];
  const mask = shape === 'cookie' ? 'cookie' : 'rounded-full';
  const inner = (
    <span
      className={clsx(
        'relative flex shrink-0 items-center justify-center overflow-hidden text-ink',
        mask,
        !src && tint,
      )}
      style={{ width: size, height: size }}
    >
      {src ? (
        <Img src={src} alt="" fill sizes={`${size * 2}px`} className="object-cover" />
      ) : (
        <span className="font-extrabold" style={{ fontSize: Math.max(11, size * 0.38) }} aria-hidden>
          {initials(name)}
        </span>
      )}
    </span>
  );
  if (!ring) return <span className={clsx('inline-flex', className)}>{inner}</span>;
  return (
    <span
      className={clsx('prism inline-flex shrink-0 items-center justify-center', mask, className)}
      style={{ width: size + 8, height: size + 8 }}
    >
      <span
        className={clsx('flex items-center justify-center bg-bg', mask)}
        style={{ width: size + 4, height: size + 4 }}
      >
        {inner}
      </span>
    </span>
  );
}
