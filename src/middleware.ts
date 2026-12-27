import { NextResponse, type NextRequest } from "next/server";

const SESSION_COOKIE_NAME = "schemio_session";

/**
 * Edge-safe session presence guard for protected dashboard routes.
 * Full cryptographic hash lookup & expiry enforcement happens server-side in
 * `getSessionUser()` on every API call.
 */
export function middleware(req: NextRequest) {
  const token = req.cookies.get(SESSION_COOKIE_NAME)?.value;

  if (!token) {
    const signInUrl = new URL("/signin", req.url);
    const requestedPath = `${req.nextUrl.pathname}${req.nextUrl.search}`;
    signInUrl.searchParams.set("next", requestedPath);
    return NextResponse.redirect(signInUrl);
  }

  return NextResponse.next();
}

export const config = {
  matcher: ["/dashboard/:path*", "/profile/:path*"],
};
