/** `YYYY-MM-DDTHH:mm` in the browser's local time, for `<input type="datetime-local">`. */
export function localDateTime(d: Date): string {
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

/** A datetime-local value (local time) as an ISO instant, or null when empty. */
export const isoFromLocal = (value: string | undefined | null): string | null =>
  value ? new Date(value).toISOString() : null;
