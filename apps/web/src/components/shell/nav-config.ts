import { Compass, Heart, Home, MapPin, ShoppingBag, Store, Users, type LucideIcon } from 'lucide-react';

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Desktop rail (§5.1). */
export const RAIL: NavItem[] = [
  { href: '/', label: 'For you', icon: Home },
  { href: '/following', label: 'Following', icon: Users },
  { href: '/nearby', label: 'Nearby', icon: MapPin },
  { href: '/explore', label: 'Explore', icon: Compass },
  { href: '/saved', label: 'Saved', icon: Heart },
  { href: '/orders', label: 'Orders', icon: ShoppingBag },
  { href: '/seller', label: 'Seller hub', icon: Store },
];

/** Routes rendered as the always-dark, full-height video feed. */
export const FEED_ROUTES = ['/', '/following', '/nearby'];

/** Deep routes hide the phone pill nav, as in the app (checkout, a chat thread, selling). */
const DEEP = [
  /^\/checkout\//,
  /^\/inbox\/[^/]+$/,
  /^\/sell(\/|$)/,
  /^\/map$/,
  /^\/sign-(in|up)$/,
  /^\/forgot-password$/,
  /^\/welcome$/,
  /^\/(@|%40)[^/]+\/[^/]+$/,
  /^\/listings\/[^/]+\/edit$/,
];

export const isFeedRoute = (p: string) => FEED_ROUTES.includes(p);

/** Phone tabs (the pill nav): no Back button there. */
const TOP_LEVEL = ['/explore', '/inbox', '/account'];
export const isTopLevel = (p: string) => isFeedRoute(p) || TOP_LEVEL.includes(p);

/** Deep routes without their own back control get a slim back bar on phones. */
const BACK_BAR = [/^\/checkout\//, /^\/sign-(in|up)$/, /^\/forgot-password$/, /^\/welcome$/];
export const needsBackBar = (p: string) => BACK_BAR.some((r) => r.test(p));

/** Where Back goes when there is no in-app history (opened from a link or a refresh). */
export function parentOf(p: string): string {
  for (const root of ['/orders', '/seller', '/account', '/inbox']) if (p.startsWith(`${root}/`)) return root;
  if (['/saved', '/orders', '/notifications', '/seller', '/help', '/about', '/terms', '/privacy'].includes(p))
    return '/account';
  if (/^\/sign-up$|^\/forgot-password$/.test(p)) return '/sign-in';
  if (/^\/(sign-in|welcome)$/.test(p)) return '/';
  return '/explore';
}
export const isDeepRoute = (p: string) => DEEP.some((r) => r.test(p));

export const isActive = (pathname: string, href: string) =>
  href === '/' ? pathname === '/' : pathname === href || pathname.startsWith(`${href}/`);
