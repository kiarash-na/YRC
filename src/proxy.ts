import { NextResponse, type NextRequest } from "next/server";

import { E2E_COOKIE, e2eCookieValid } from "@/lib/e2e";
import { whoIs } from "@/lib/sign-in";

/** Routes that require a logged-in member. */
const PROTECTED_PREFIXES = ["/admin", "/profile", "/checkin"];

/**
 * Next 16 "proxy" (formerly middleware): gates the member-only routes and
 * prolongs the session, at most once a day. Public pages are cached for
 * everybody, so it stays away from them: no visitor's cookie can get into the
 * page cache.
 */
export async function proxy(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const { user, cookies } = await whoIs(request.headers, true);

  const needsAuth = PROTECTED_PREFIXES.some((prefix) => path === prefix || path.startsWith(`${prefix}/`));
  // Token-free e2e mode (src/lib/e2e.ts): the test admin has no session;
  // requireAdmin() admits it. Off unless explicitly configured.
  const e2eAdmin = path.startsWith("/admin") && e2eCookieValid(request.cookies.get(E2E_COOKIE)?.value);

  let response = NextResponse.next({ request });
  if (needsAuth && !user && !e2eAdmin) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("next", path + request.nextUrl.search);
    response = NextResponse.redirect(loginUrl);
  }
  for (const cookie of cookies) response.headers.append("set-cookie", cookie);
  return response;
}

export const config = {
  matcher: ["/admin/:path*", "/profile/:path*", "/checkin/:path*", "/login"],
};
