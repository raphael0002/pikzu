/**
 * Material 3 Expressive outlines used as clip-paths (.cookie, .clover), mirroring the Android
 * `MaterialShapes` Cookie9 and Clover4. Rendered once in the root layout.
 */
function polarPath(lobes: number, depth: number, steps = 144): string {
  const pts: string[] = [];
  for (let i = 0; i < steps; i++) {
    const t = (i / steps) * Math.PI * 2;
    // Rounded scallops: a cosine wave on the radius, normalised into the unit box.
    const r = (1 - depth + depth * (0.5 + 0.5 * Math.cos(lobes * t))) * 0.5;
    pts.push(`${(0.5 + r * Math.cos(t)).toFixed(4)} ${(0.5 + r * Math.sin(t)).toFixed(4)}`);
  }
  return `M${pts.join('L')}Z`;
}

const COOKIE = polarPath(9, 0.12);
const CLOVER = polarPath(4, 0.26);

export function ShapeDefs() {
  return (
    <svg width="0" height="0" aria-hidden className="absolute">
      <defs>
        <clipPath id="pz-cookie" clipPathUnits="objectBoundingBox">
          <path d={COOKIE} />
        </clipPath>
        <clipPath id="pz-clover" clipPathUnits="objectBoundingBox">
          <path d={CLOVER} />
        </clipPath>
      </defs>
    </svg>
  );
}
