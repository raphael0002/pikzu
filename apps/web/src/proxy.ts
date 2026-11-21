import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next 16 request proxy.
 * 1. Signed-out visitors to account pages go to sign-in (cookie presence only; the API
 *    enforces real authorization).
 * 2. The item overlay route `@modal/(.)[handle]/[slug]` intercepts *every* two-segment URL
 *    (/tag/x, /c/x, /orders/x, …), which left the URL changed but the page unchanged. Item
 *    URLs are /@shop/slug, so for any other two-segment path drop `next-url` (the header the
 *    interception rewrite keys on) and the real page renders.
 */
const PROTECTED = ['/checkout', '/orders', '/inbox', '/seller', '/account'];
const SESSION_COOKIES = ['pikzu.session_token', '__Secure-pikzu.session_token'];
const TWO_SEGMENTS = /^\/([^/]+)\/[^/]+\/?$/;

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (
    PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`)) &&
    !SESSION_COOKIES.some((name) => request.cookies.has(name))
  ) {
    const url = request.nextUrl.clone();
    url.pathname = '/sign-in';
    url.search = `?next=${encodeURIComponent(pathname + search)}`;
    return NextResponse.redirect(url);
  }
  const first = TWO_SEGMENTS.exec(pathname)?.[1];
  if (first && !decodeURIComponent(first).startsWith('@') && request.headers.has('next-url')) {
    const headers = new Headers(request.headers);
    headers.delete('next-url');
    return NextResponse.next({ request: { headers } });
  }
  return NextResponse.next();
}

export const config = {
  // Everything but API calls, Next internals and files.
  matcher: ['/((?!v1/|_next/|.*\\.[a-z0-9]+$).*)'],
};
