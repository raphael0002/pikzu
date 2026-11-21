import { NextResponse, type NextRequest } from 'next/server';

/** Everything except sign-in needs a session cookie; the API enforces staff roles on every call. */
const SESSION_COOKIES = ['pikzu.session_token', '__Secure-pikzu.session_token'];

export function proxy(request: NextRequest) {
  if (SESSION_COOKIES.some((name) => request.cookies.has(name))) return NextResponse.next();
  const url = request.nextUrl.clone();
  url.pathname = '/sign-in';
  url.search = '';
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ['/((?!sign-in|v1|_next|icon.svg|favicon.ico|favicon.svg|apple-touch-icon.png).*)'],
};
