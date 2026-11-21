import Link from 'next/link';

/**
 * Pikzu "Split P" brand artwork (logo kit 01-logo-svg). The P takes the text colour (white on
 * dark, black on light, as the kit's on-dark / on-light files); the heel and i-dot are always
 * Pikzu Orange. No gradients, glows or shadows on the logo (brand guidelines).
 */
export const PIKZU_ORANGE = '#FF6A1A';
const P =
  'M64 40 A14 14 0 0 1 78 26 H128 A64 64 0 0 1 128 154 H64 Z M123.91 67.33 L155.68 85.67 A5 5 0 0 1 155.68 94.33 L123.91 112.67 A5 5 0 0 1 116.41 108.34 L116.41 71.66 A5 5 0 0 1 123.91 67.33 Z';
const HEEL = 'M128 166 H64 A64 64 0 0 0 128 230 Z';
const WORD = [
  'M5 70 H35 V230 H5 Z',
  'M127 70 H157 V170 H127 Z',
  'M179 14 H209 V170 H179 Z',
  'M238 70 H280.43 L209 141.43 V99 Z',
  'M240 170 H282.43 L219.215 106.785 L198 128 Z',
  'M304.43 70 H384.43 V100 H304.43 Z',
  'M304.43 140 H384.43 V170 H304.43 Z',
  'M346.43 98 H386.43 L342.43 142 H302.43 Z',
  'M406.43 70 H436.43 V121.5 H406.43 Z',
  'M476.43 70 H506.43 V170 H476.43 Z',
  'M436.43 119 L436.43 120 A20 20 0 0 0 476.43 120 L476.43 119 L506.43 119 L506.43 120 A50 50 0 0 1 406.43 120 L406.43 119 Z',
];
const WORD_O =
  'M5 120 A50 50 0 1 1 105 120 A50 50 0 1 1 5 120 Z M35 120 A20 20 0 1 0 75 120 A20 20 0 1 0 35 120 Z';
const I_DOT = 'M157 22 H127 A30 30 0 0 0 157 52 Z';

/** The Split P mark alone (cropped to the artwork). */
export function LogoSymbol({ className }: { className?: string }) {
  return (
    <svg viewBox="58 20 140 216" className={className} aria-hidden>
      <path d={P} fillRule="evenodd" className="fill-text" />
      <path d={HEEL} fill={PIKZU_ORANGE} />
    </svg>
  );
}

/** App icon: the white mark on the Pikzu Black tile (kit 03-app-icon). */
export function AppIcon({ className = 'size-9' }: { className?: string }) {
  return (
    <svg viewBox="0 0 1024 1024" className={className} aria-hidden>
      <rect width="1024" height="1024" rx="230.4" fill="#0B0B0D" />
      <g transform="translate(126.49 126.49) scale(3.01176)">
        <path d={P} fillRule="evenodd" fill="#FFFFFF" />
        <path d={HEEL} fill={PIKZU_ORANGE} />
      </g>
    </svg>
  );
}

/** The "pikzu" wordmark in the text colour with the orange i-dot. */
export function Wordmark({ className = 'h-5' }: { className?: string }) {
  return (
    <svg viewBox="0 10 512 224" className={className} aria-hidden>
      <g className="fill-text">
        {WORD.map((d) => (
          <path key={d} d={d} />
        ))}
        <path d={WORD_O} fillRule="evenodd" />
      </g>
      <path d={I_DOT} fill={PIKZU_ORANGE} />
    </svg>
  );
}

/** Horizontal lockup (kit pikzu-horizontal): mark + wordmark. */
export function LogoLockup({ className = 'h-7' }: { className?: string }) {
  return (
    <svg viewBox="0 20 598 216" className={className} aria-hidden>
      <g transform="translate(-64 0)">
        <path d={P} fillRule="evenodd" className="fill-text" />
        <path d={HEEL} fill={PIKZU_ORANGE} />
      </g>
      <g transform="translate(159.70 24.80) scale(0.86)">
        <g className="fill-text">
          {WORD.map((d) => (
            <path key={d} d={d} />
          ))}
          <path d={WORD_O} fillRule="evenodd" />
        </g>
        <path d={I_DOT} fill={PIKZU_ORANGE} />
      </g>
    </svg>
  );
}

/** Header logo: the horizontal lockup, or the mark alone when compact. */
export function Logo({ compact = false, onClick }: { compact?: boolean; onClick?: () => void }) {
  return (
    <Link
      href="/"
      onClick={onClick}
      aria-label="Pikzu home"
      className="press flex h-11 shrink-0 items-center rounded-lg px-1"
    >
      {compact ? <LogoSymbol className="h-8 w-auto" /> : <LogoLockup className="h-7 w-auto" />}
    </Link>
  );
}
