/** Sell-flow rules shared by the form and its tests (SellScreen.kt parity). */

export const TITLE_MAX = 80;
export const DESCRIPTION_MAX = 1000;
export const MAX_PHOTOS = 8;
export const MAX_TAGS = 10;
export const HANDLE_RE = /^[a-zA-Z0-9_]{3,24}$/;

export type DiscountMode = 'none' | 'percent' | 'rupees';

/** Sale price in paisa from a % (1–90) or a rupee discount; null when invalid or none. */
export function salePrice(pricePaisa: number, mode: DiscountMode, value: number): number | null {
  if (mode === 'none' || !pricePaisa || !value) return null;
  if (mode === 'percent') {
    if (value < 1 || value > 90) return null;
    return Math.round((pricePaisa * (100 - value)) / 100 / 100) * 100;
  }
  const off = value * 100;
  if (off <= 0 || off >= pricePaisa) return null;
  return pricePaisa - off;
}

/** "#Street Wear!" → "streetwear"; same normalisation as the API (NFKC, lowercase, no symbols). */
export function normalizeTag(raw: string): string {
  return raw
    .normalize('NFKC')
    .toLowerCase()
    .replace(/^#+/, '')
    .replace(/[^\p{L}\p{M}\p{N}_]/gu, '')
    .slice(0, 30);
}

/** Unit suffix from a spec key: chestCm → cm, storageGb → GB, weightKg → kg, batteryMah → mAh. */
export function unitFor(key: string): string | null {
  const m = /(Cm|Mm|Gb|Tb|Kg|G|Mah|Inch|Inches|Mp|Hz|W)$/.exec(key);
  if (!m) return null;
  return {
    Cm: 'cm',
    Mm: 'mm',
    Gb: 'GB',
    Tb: 'TB',
    Kg: 'kg',
    G: 'g',
    Mah: 'mAh',
    Inch: 'in',
    Inches: 'in',
    Mp: 'MP',
    Hz: 'Hz',
    W: 'W',
  }[m[1]!]!;
}

/** Segmented control for ≤ 4 short choices, otherwise a select (CategoryForm.kt). */
export const useSegments = (options: string[]) => options.length <= 4 && options.every((o) => o.length <= 14);

/** "fyp" handle ideas from a shop name: "Ktm Thrift House" → "ktm_thrift_house". */
export const handleFromName = (name: string) =>
  name
    .toLowerCase()
    .normalize('NFKD')
    .replace(/[^\w\s]/g, '')
    .trim()
    .replace(/\s+/g, '_')
    .slice(0, 24);
