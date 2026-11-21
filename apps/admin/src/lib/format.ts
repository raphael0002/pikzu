export { formatNpr } from '@pikzu/contracts';

/** "21 Nov, 14:05" */
export const when = (iso: string | null | undefined) =>
  iso
    ? new Date(iso).toLocaleString('en-GB', {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
      })
    : '—';

/** "21 Nov 2026" */
export const day = (iso: string | null | undefined) =>
  iso ? new Date(iso).toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : '—';

const RTF = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

/** "3 hours ago", "in 2 days" */
export function ago(iso: string | null | undefined) {
  if (!iso) return '—';
  const s = (new Date(iso).getTime() - Date.now()) / 1000;
  const abs = Math.abs(s);
  if (abs < 60) return RTF.format(Math.round(s), 'second');
  if (abs < 3600) return RTF.format(Math.round(s / 60), 'minute');
  if (abs < 86_400) return RTF.format(Math.round(s / 3600), 'hour');
  if (abs < 30 * 86_400) return RTF.format(Math.round(s / 86_400), 'day');
  return day(iso);
}

export const METHOD: Record<string, string> = {
  esewa: 'eSewa',
  khalti: 'Khalti',
  connectips: 'connectIPS',
  cod: 'Cash on delivery',
};

/** "PAID_HELD" → "Paid held" */
export const humanize = (v: string) =>
  v
    .replace(/[_.]/g, ' ')
    .toLowerCase()
    .replace(/^\w/, (c) => c.toUpperCase());

/** Download rows as CSV (Excel-safe: BOM, quoted cells, formula injection neutralised). */
export function downloadCsv<T>(name: string, rows: T[], cols: [string, (r: T) => unknown][]) {
  const cell = (v: unknown) => {
    let s = v === null || v === undefined ? '' : String(v);
    if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
    return `"${s.replace(/"/g, '""')}"`;
  };
  const csv = [
    cols.map(([h]) => cell(h)).join(','),
    ...rows.map((r) => cols.map(([, f]) => cell(f(r))).join(',')),
  ].join('\r\n');
  const url = URL.createObjectURL(new Blob(['﻿', csv], { type: 'text/csv;charset=utf-8' }));
  const a = Object.assign(document.createElement('a'), { href: url, download: `${name}.csv` });
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

/** Fraction change, null when there is no base to compare with. */
export const change = (now: number, before: number | undefined) =>
  before === undefined || before === 0 ? null : (now - before) / before;
