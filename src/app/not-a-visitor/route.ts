import type { NextRequest } from "next/server";
import { cookieNames, dashboardConfig, OWN_DEVICE_TTL_S } from "@/lib/dashboard/config";

export const runtime = "nodejs";

/**
 * Opened once in each of our own browsers that never signs in to the portal, so its visits aren't counted.
 * It sets the same mark as src/proxy.ts and says so; nothing links here. `?count=1` takes the mark away.
 */
export async function GET(req: NextRequest) {
  const again = req.nextUrl.searchParams.has("count");
  const text = again
    ? ["Visits are counted again", "Visits from this browser count again in the daily totals.", "/not-a-visitor", "Don't count this browser"]
    : ["This browser isn't counted", "Visits from this browser no longer count in the daily totals of wonderapps.biz. A small cookie remembers it for 400 days. Private windows and other browsers need this page opened too.", "/not-a-visitor?count=1", "Count this browser again"];
  const [title, body, href, link] = text;
  const html = `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title>
<body style="margin:0;font:18px/1.5 system-ui,sans-serif;color-scheme:light dark"><main style="max-width:32rem;margin:15vh auto;padding:0 1.5rem"><h1 style="font-size:1.6rem">${title}</h1><p>${body}</p><p><a href="${href}">${link}</a> · <a href="/">Free tools</a></p></main></body></html>`;
  const res = new Response(html, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-store", "X-Robots-Tag": "noindex, nofollow" } });
  res.headers.append("Set-Cookie", `${cookieNames().own}=1; Path=/; HttpOnly; SameSite=Lax; Max-Age=${again ? 0 : OWN_DEVICE_TTL_S}${dashboardConfig.isProd() ? "; Secure" : ""}`);
  return res;
}
