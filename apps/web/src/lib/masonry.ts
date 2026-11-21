/**
 * Pinterest masonry placement (§6.3). Shortest-column, with every tile's height known before
 * images load (width / height ratio per listing), so nothing shifts and appending a page never
 * moves existing tiles. Positions are emitted as CSS `calc()` over container-query width
 * (`cqw`), so the server render is already final: no measuring, no layout shift.
 */

/**
 * Column count per breakpoint of the grid's own width (container queries in globals.css), so
 * a grid beside a filter panel gets fewer, larger tiles than a full-width one.
 */
export const BREAKPOINTS = [
  { min: 0, cols: 2, gap: 12 },
  { min: 560, cols: 3, gap: 12 },
  { min: 820, cols: 4, gap: 16 },
  { min: 1080, cols: 5, gap: 16 },
  { min: 1360, cols: 6, gap: 16 },
] as const;

/** Nominal column width per layout, only used to break near-ties when choosing a column. */
const NOMINAL_CW: Record<number, number> = { 2: 170, 3: 220, 4: 200, 5: 210, 6: 220 };

export interface Placement {
  col: number;
  /** Σ(1 / ratio) of tiles above it in its column (height in column widths). */
  above: number;
  /** Number of tiles above it in its column. */
  count: number;
}

export interface Layout {
  cols: number;
  gap: number;
  items: Placement[];
  /** Per column: [Σ(1/ratio), count]. */
  columns: [number, number][];
}

/**
 * Assigns each tile (by width / height ratio) to the currently shortest column.
 * `extra` is the fixed height under each image (price, title, meta) in px.
 */
export function placeTiles(ratios: number[], cols: number, gap: number, extra: number): Layout {
  const cw = NOMINAL_CW[cols] ?? 200;
  const columns: [number, number][] = Array.from({ length: cols }, () => [0, 0]);
  const height = ([s, k]: [number, number]) => s * cw + k * (extra + gap);
  const items = ratios.map((ratio) => {
    let col = 0;
    for (let c = 1; c < cols; c++) if (height(columns[c]!) < height(columns[col]!) - 0.5) col = c;
    const [above, count] = columns[col]!;
    columns[col] = [above + 1 / ratio, count + 1];
    return { col, above, count };
  });
  return { cols, gap, items, columns };
}

const r = (n: number) => +n.toFixed(4);

/** CSS for one tile in one layout: left / top / width as calc() over 100cqw. */
export function tileCss(p: Placement, cols: number, gap: number, extra: number) {
  const cw = `((100cqw - ${(cols - 1) * gap}px) / ${cols})`;
  return {
    left: `calc(${p.col} * (${cw} + ${gap}px))`,
    top: `calc(${cw} * ${r(p.above)} + ${p.count * (extra + gap)}px)`,
    width: `calc(${cw})`,
  };
}

/** Container height: the tallest column. */
export function containerHeight(layout: Layout, extra: number) {
  const { cols, gap } = layout;
  const cw = `((100cqw - ${(cols - 1) * gap}px) / ${cols})`;
  const parts = layout.columns
    .filter(([, k]) => k > 0)
    .map(([s, k]) => `calc(${cw} * ${r(s)} + ${k * (extra + gap) - gap}px)`);
  return parts.length ? `max(${parts.join(', ')})` : '0px';
}
