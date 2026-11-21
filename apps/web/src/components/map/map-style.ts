/** OpenFreeMap styles (allowed by the CSP): dark "fiord" on dark theme, "positron" on light. */
export function mapStyle(forceDark = false): string {
  const dark =
    forceDark || (typeof document !== 'undefined' && document.documentElement.classList.contains('dark'));
  return `https://tiles.openfreemap.org/styles/${dark ? 'fiord' : 'positron'}`;
}

/** Nepal's bounding box (map views are clamped to it). */
export const NEPAL_BOUNDS: [[number, number], [number, number]] = [
  [79.9, 26.3],
  [88.3, 30.5],
];
export const KATHMANDU = { lat: 27.7172, lng: 85.324 };
