import type { NextRequest } from "next/server";
import { restRpc } from "@/lib/content/supabase";
import { cookieNames, dashboardConfig } from "@/lib/dashboard/config";
import { clientIp, limited, sameOrigin } from "@/lib/dashboard/request-guards";
import { sessionFromToken } from "@/lib/dashboard/tokens";
import { zonedDate } from "@/lib/dashboard/window";
import { countsFor } from "@/lib/usage/events";

export const runtime = "nodejs";

const done = () => new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });

/**
 * Adds one to the day's totals of how the site is used (src/lib/usage/events.ts). The address and browser
 * of the visitor are looked at only to refuse floods and robots and to tell a phone from a computer; neither
 * is stored or logged. Always answers the same, because the page has no use for the outcome.
 */
export async function POST(req: NextRequest) {
  if (!sameOrigin(req) || Number(req.headers.get("content-length") ?? 0) > 1000) return done();
  if (limited(`usage:${clientIp(req)}`, 120, 60_000)) return done();
  // Whoever is signed in to the portal, or was on this browser, reads these numbers and is not a visitor.
  if (req.cookies.has(cookieNames().own)) return done();
  if (sessionFromToken(req.cookies.get(cookieNames().session)?.value)) return done();
  const write_key = process.env.PROGRESS_WRITE_KEY;
  const counts = countsFor(await req.json().catch(() => null), req.headers.get("user-agent") ?? "");
  if (!write_key || !counts.length) return done();
  const p_day = zonedDate(new Date(), dashboardConfig.timeZone());
  await Promise.all(counts.map((c) => restRpc("record_site_usage", { write_key, p_day, p_kind: c.kind, p_name: c.name, p_detail: c.detail }))).catch((e: unknown) =>
    console.error("[usage] not counted:", e instanceof Error ? e.message : e),
  );
  return done();
}
