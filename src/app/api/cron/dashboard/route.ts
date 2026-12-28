import { timingSafeEqual } from "node:crypto";
import { after, NextResponse } from "next/server";
import { noStore } from "@/lib/dashboard/request-guards";
import { alertOnProblems } from "@/lib/dashboard/alerts";
import { dashProducts, namesOf } from "@/lib/dashboard/products";
import { collectAndStore } from "@/lib/dashboard/store";
import { collectMembers } from "@/lib/marketing/members-store";
import { collectIfOn } from "@/lib/marketing/store";
import { watchAll } from "@/lib/releases/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Vercel Cron calls this every four hours (vercel.json; the first run is before the newsletters) with
 * `Authorization: Bearer $CRON_SECRET`. It collects every dashboard period for every product
 * and stores them as today's numbers; pages and newsletters read only what is stored. If the
 * store fails or a connected product can't be read, the people who can sign in get one email.
 * YouTube and Instagram numbers and new members per source, for the Marketing pages, are read in the same run.
 * Only the morning run (no `run` in the address) emails, so a long outage is one email a day.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || secret.length < 16 || !process.env.PROGRESS_WRITE_KEY) {
    console.error("[dashboard] CRON_SECRET or PROGRESS_WRITE_KEY is missing; refusing to run.");
    return NextResponse.json({ ok: false, error: "Not configured." }, { status: 503, headers: noStore });
  }
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!same(given, secret)) return NextResponse.json({ ok: false }, { status: 401, headers: noStore });

  // A second clock for the releases, in case their own (/api/cron/releases) isn't called.
  after(() => watchAll().catch(() => console.error("[releases] the look-over didn't finish")));
  // Marketing numbers come along; a problem there shows on its own pages and never fails this run.
  const [r, marketing, members] = await Promise.all([collectAndStore(), collectIfOn(), collectMembers()]);
  if (marketing) console.log(`[marketing] read ${marketing.read} channels, ${marketing.problems.length} problems`);
  console.log(`[marketing] members of ${members.read} apps read, ${members.failed} failed`);
  console.log(`[dashboard] collection: stored ${r.stored} rows in ${r.ms} ms; ${r.products.map((p) => `${p.slug}=${p.status}`).join(", ")}`);
  const names = await dashProducts().then(namesOf).catch(() => ({}) as Record<string, string>);
  const alerted = new URL(req.url).searchParams.has("run") ? false : await alertOnProblems(r, names);
  return NextResponse.json({ ok: r.ok, stored: r.stored, ms: r.ms, products: r.products, error: r.storeError, alerted }, { status: r.ok ? 200 : 502, headers: noStore });
}
