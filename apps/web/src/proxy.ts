import { NextResponse, type NextRequest } from 'next/server';

/**
 * Next 16 request proxy: send signed-out visitors to sign-in for account pages.
 * This only checks that a session cookie exists; the API enforces real authorization.
 */
const PROTECTED = ['/checkout', '/orders', '/inbox', '/seller', '/account'];
const SESSION_COOKIES = ['pikzu.session_token', '__Secure-pikzu.session_token'];

export function proxy(request: NextRequest) {
  const { pathname, search } = request.nextUrl;
  if (!PROTECTED.some((p) => pathname === p || pathname.startsWith(`${p}/`))) return NextResponse.next();
  if (SESSION_COOKIES.some((name) => request.cookies.has(name))) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/sign-in';
  url.search = `?next=${encodeURIComponent(pathname + search)}`;
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/checkout/:path*', '/orders/:path*', '/inbox/:path*', '/seller/:path*', '/account/:path*'],
};
