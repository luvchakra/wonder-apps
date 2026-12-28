import { NextResponse, type NextRequest } from "next/server";
import { cookieNames, dashboardConfig, OWN_DEVICE_TTL_S } from "@/lib/dashboard/config";
import { sessionFromToken } from "@/lib/dashboard/tokens";

/**
 * First gate for the founder dashboard. Anything under /dashboard or /api/dashboard
 * needs a valid session cookie, except the sign-in page and the sign-in endpoints.
 * Pages and route handlers check the session again themselves (see session.ts), so a
 * proxy bypass would still not expose data.
 */
const PUBLIC = [/^\/dashboard\/login\/?$/, /^\/api\/dashboard\/auth\/(request|verify|google|google\/callback)\/?$/];

export function proxy(req: NextRequest) {
  const { pathname } = req.nextUrl;
  const headers = {
    "Cache-Control": "no-store, max-age=0",
    "X-Robots-Tag": "noindex, nofollow",
    "X-Frame-Options": "DENY",
    "Referrer-Policy": "same-origin",
    "X-Content-Type-Options": "nosniff",
  };

  const signedIn = !!sessionFromToken(req.cookies.get(cookieNames().session)?.value);
  if (!PUBLIC.some((re) => re.test(pathname))) {
    if (!signedIn) {
      if (pathname.startsWith("/api/")) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401, headers });
      // The link in a change request's email comes back to it after signing in.
      const change = /^\/dashboard\/tickets\/changes\/(\d{1,9})\/?$/.exec(pathname)?.[1];
      return NextResponse.redirect(new URL(`/dashboard/login${change ? `?to=change-${change}` : ""}`, req.url), { headers });
    }
  }
  const res = NextResponse.next();
  for (const [k, v] of Object.entries(headers)) res.headers.set(k, v);
  if (signedIn && !req.cookies.has(cookieNames().own)) res.cookies.set(cookieNames().own, "1", { httpOnly: true, secure: dashboardConfig.isProd(), sameSite: "lax", path: "/", maxAge: OWN_DEVICE_TTL_S });
  return res;
}

export const config = { matcher: ["/dashboard/:path*", "/api/dashboard/:path*"] };
