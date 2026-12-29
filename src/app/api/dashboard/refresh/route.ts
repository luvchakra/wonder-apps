import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { askForSkillUpCount } from "@/lib/dashboard/fresh-count";
import { recordDocuments } from "@/lib/dashboard/development";
import { collectMembers } from "@/lib/marketing/members-store";
import { collectAndStore } from "@/lib/dashboard/store";
import { recordAll } from "@/lib/progress/record";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

/** The dashboard's Refresh button: collect every period for every product and every build tracker now, store it as today's numbers. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return NextResponse.json({ ok: false, error: "Not signed in." }, { status: 401, headers: noStore });
  if (!sameOrigin(req)) return NextResponse.json({ ok: false }, { status: 403, headers: noStore });
  if (limited(`refresh:${session.email}:${clientIp(req)}`, 10, 60 * 60_000))
    return NextResponse.json({ ok: false, error: "That's a lot of refreshes. Try again in a few minutes." }, { status: 429, headers: noStore });

  const key = process.env.PROGRESS_WRITE_KEY;
  // WonderWorks works Skill Up's totals out first, then its numbers are read; the other products don't wait for it.
  const count = askForSkillUpCount().catch(() => "failed" as const);
  const [skillUp, r, trackers, documents] = await Promise.all([count, collectAndStore(undefined, { first: { wonderworks: count } }), key ? recordAll(key) : [], key ? recordDocuments(key) : [], collectMembers()]);
  if (trackers.some((t) => t.ok)) revalidateTag("progress", { expire: 0 });
  // Copy edited in the database shows on the site right away instead of within the hour.
  revalidateTag("content", { expire: 0 });
  const unread = [...trackers.filter((t) => !t.ok).map((t) => t.slug), ...documents.filter((d) => !d.ok).map((d) => d.source)];
  if (unread.length) console.error(`[progress] refresh couldn't read: ${unread.join(", ")}`);
  console.log(`[dashboard] refresh: stored ${r.stored} rows in ${r.ms} ms; ${r.products.map((p) => `${p.slug}=${p.status}`).join(", ")}`);
  return NextResponse.json(
    { ok: r.ok, stored: r.stored, ms: r.ms, products: r.products, unread: unread.length, skillUp, error: r.storeError },
    { status: r.ok ? 200 : 502, headers: noStore },
  );
}
