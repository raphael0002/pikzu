export type Frequency = 'once' | 'session' | 'daily' | 'always';

const DAY = 86_400_000;

/**
 * Should an announcement show now? `lastSeen` is when this version was last shown on this
 * device (ms, from storage), `sessionSeen` whether it was shown in this browser session,
 * `loadSeen` whether it already showed since this page load (never twice per load).
 */
export function isAnnouncementDue(
  frequency: Frequency,
  state: { lastSeen?: number; sessionSeen: boolean; loadSeen: boolean },
  now = Date.now(),
): boolean {
  if (state.loadSeen) return false;
  switch (frequency) {
    case 'always':
      return true;
    case 'session':
      return !state.sessionSeen;
    case 'daily':
      return !state.lastSeen || now - state.lastSeen > DAY;
    default:
      return !state.lastSeen;
  }
}

/** Admin link formats → an href: `/path`, `#tag`, `category:slug`, `@handle`, https URL. */
export function announcementHref(link: string | null | undefined): string | null {
  if (!link) return null;
  if (link.startsWith('/') && !link.startsWith('//')) return link;
  if (link.startsWith('#')) return `/tag/${encodeURIComponent(link.slice(1))}`;
  if (link.startsWith('category:')) return `/c/${encodeURIComponent(link.slice(9))}`;
  if (link.startsWith('@')) return `/${link}`;
  return link.startsWith('https://') ? link : null;
}
