export interface ClipUrls {
  r1080: string | null;
  r720: string | null;
  r480: string | null;
  r240?: string | null;
}

export interface NetworkHints {
  type?: string;
  effectiveType?: string;
  saveData?: boolean;
}

/**
 * Same network rules as Android: data saver (or 2G/3G) → 240/480; metered → 480/720;
 * Wi-Fi/ethernet → 720/1080; the HD toggle asks for 1080 first. Falls back to whatever exists.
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
  const wifi = net.type === 'wifi' || net.type === 'ethernet';
  const order: (keyof ClipUrls)[] =
    options.dataSaver || slow
      ? ['r240', 'r480', 'r720', 'r1080']
      : options.hd
        ? ['r1080', 'r720', 'r480', 'r240']
        : wifi || net.type === undefined
          ? ['r720', 'r1080', 'r480', 'r240']
          : ['r480', 'r720', 'r240', 'r1080'];
  for (const key of order) if (clip[key]) return clip[key] ?? null;
  return null;
}

/** Data saver and 2G/3G skip preloading the next clips. */
export function shouldPreload(options: { dataSaver?: boolean; connection?: NetworkHints }) {
  const net = options.connection ?? {};
  return !(
    options.dataSaver ||
    net.saveData ||
    net.effectiveType === '2g' ||
    net.effectiveType === 'slow-2g'
  );
}

/** Reads the Network Information API where the browser supports it. */
export function currentNetwork(): NetworkHints {
  if (typeof navigator === 'undefined') return {};
  const connection = (navigator as Navigator & { connection?: NetworkHints }).connection;
  return connection
    ? { type: connection.type, effectiveType: connection.effectiveType, saveData: connection.saveData }
    : {};
}
