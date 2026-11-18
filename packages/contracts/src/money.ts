/**
 * All money is held as integer paisa (NPR 1 = 100 paisa). Convert to rupees only at
 * boundaries that require it (eSewa form fields, display).
 */
export type Paisa = number;

export const PAISA_PER_RUPEE = 100;

export function assertPaisa(value: number, label = 'amount'): asserts value is Paisa {
  if (!Number.isSafeInteger(value) || value < 0) {
    throw new RangeError(`${label} must be a non-negative integer number of paisa, got ${value}`);
  }
}

export function rupeesToPaisa(rupees: number): Paisa {
  if (!Number.isFinite(rupees) || rupees < 0) {
    throw new RangeError(`rupees must be a finite non-negative number, got ${rupees}`);
  }
  // toFixed(2) removes binary float noise (0.1 + 0.2) before scaling.
  return Math.round(Number(rupees.toFixed(2)) * PAISA_PER_RUPEE);
}

/** Rupee string for gateways that take rupees (eSewa): "1385" or "1385.50". */
export function paisaToRupeeString(paisa: Paisa): string {
  assertPaisa(paisa);
  const rupees = Math.trunc(paisa / PAISA_PER_RUPEE);
  const rest = paisa % PAISA_PER_RUPEE;
  return rest === 0 ? String(rupees) : `${rupees}.${String(rest).padStart(2, '0')}`;
}

const wholeFormatter = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 0 });
const fractionFormatter = new Intl.NumberFormat('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

/** "Rs 1,00,000" — lakh grouping; shows paisa only when non-zero. */
export function formatNpr(paisa: Paisa): string {
  assertPaisa(paisa);
  const formatter = paisa % PAISA_PER_RUPEE === 0 ? wholeFormatter : fractionFormatter;
  return `Rs ${formatter.format(paisa / PAISA_PER_RUPEE)}`;
}

/**
 * Splits `total` paisa in proportion to `weights` using the largest-remainder method,
 * so the parts always sum to exactly `total` (e.g. a bundle offer across items).
 */
export function allocateProportionally(total: Paisa, weights: readonly number[]): Paisa[] {
  assertPaisa(total, 'total');
  const sum = weights.reduce((a, b) => a + b, 0);
  if (weights.length === 0 || sum <= 0) throw new RangeError('weights must be non-empty and positive');
  const exact = weights.map((w) => (total * w) / sum);
  const parts = exact.map(Math.floor);
  let remainder = total - parts.reduce((a, b) => a + b, 0);
  const order = exact
    .map((value, index) => ({ index, frac: value - Math.floor(value) }))
    .sort((a, b) => b.frac - a.frac || a.index - b.index);
  for (const { index } of order) {
    if (remainder === 0) break;
    parts[index]! += 1;
    remainder -= 1;
  }
  return parts;
}
