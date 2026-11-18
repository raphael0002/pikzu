export interface ClipUrls {
  r1080: string | null;
  r720: string | null;
  r480: string | null;
}

export interface NetworkHints {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
}

/**
 * Data-light playback (plan: 720p on mobile data, 1080p on Wi-Fi or "HD",
 * 480p in data-saver mode). Rs 35/GB is cheap in dollars but real for students.
 */
export function pickRendition(
  clip: ClipUrls,
  options: { dataSaver?: boolean; hd?: boolean; connection?: NetworkHints },
): string | null {
  const net = options.connection ?? {};
  const slow =
    net.saveData ||
    net.effectiveType === '2g' ||
    net.effectiveType === 'slow-2g' ||
    net.effectiveType === '3g';
  const order: (keyof ClipUrls)[] =
    options.dataSaver || slow
      ? ['r480', 'r720', 'r1080']
      : options.hd || net.type === 'wifi' || net.type === 'ethernet'
        ? ['r1080', 'r720', 'r480']
        : ['r720', 'r480', 'r1080'];
  for (const key of order) if (clip[key]) return clip[key];
  return null;
}

/** Reads the Network Information API where the browser supports it. */
export function currentNetwork(): NetworkHints {
  if (typeof navigator === 'undefined') return {};
  const connection = (navigator as Navigator & { connection?: NetworkHints }).connection;
  return connection
    ? { type: connection.type, effectiveType: connection.effectiveType, saveData: connection.saveData }
    : {};
}
