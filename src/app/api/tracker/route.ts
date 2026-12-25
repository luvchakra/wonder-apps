import { NextResponse } from "next/server";
import { TRACKER_SOURCES } from "@/lib/tracker-parsers";
import { publicSlug } from "@/lib/content/load";
import { scrub } from "@/lib/scrub";
import type { ProgressRow } from "@/content/progress";
import { fetchSourceFile } from "@/lib/github-source";
import { clientIp, limited } from "@/lib/dashboard/request-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

export type TrackerRefreshResult =
  | { slug: string; ok: true; rows: ProgressRow[]; lastUpdated: string | null; currentFocus: string | null }
  | { slug: string; ok: false; error: string };

async function fetchOne(slug: string, source: (typeof TRACKER_SOURCES)[string]): Promise<TrackerRefreshResult> {
  try {
    const parsed = source.parse(await fetchSourceFile(source.raw));
    return {
      slug,
      ok: true,
      rows: parsed.rows.map((r) => ({ ...r, name: scrub(r.name), ...(r.note ? { note: scrub(r.note) } : {}) })),
      lastUpdated: parsed.lastUpdated,
      currentFocus: parsed.currentFocus ? scrub(parsed.currentFocus) : null,
    };
  } catch (err) {
    // The reason names the file host, so it goes to the log and the page gets a plain sentence.
    console.warn("[tracker] refresh failed", { slug, reason: err instanceof Error ? err.message : "Unknown error" });
    return { slug, ok: false, error: "The tracker could not be read just now" };
  }
}

// GET only: this reads five fixed GitHub files server-side (avoids browser CORS) and
// never accepts input, so there is nothing here for a caller to inject or abuse.
export async function GET(req: Request) {
  // Generous: the page calls this on load and on Refresh. A burst far above that is logged and slowed.
  const ip = clientIp(req);
  if (limited(`tracker:${ip}`, 60, 10 * 60_000)) {
    console.warn("[tracker] rate limit hit", { ip });
    return NextResponse.json({ error: "Too many requests. Please try again shortly." }, { status: 429, headers: { "Retry-After": "120", "Cache-Control": "no-store" } });
  }
  const entries = Object.entries(TRACKER_SOURCES);
  const results = await Promise.all(entries.map(([slug, source]) => fetchOne(publicSlug(slug), source)));
  return NextResponse.json(
    { fetchedAt: new Date().toISOString(), results },
    { headers: { "Cache-Control": "public, max-age=0, s-maxage=45, stale-while-revalidate=120" } },
  );
}
