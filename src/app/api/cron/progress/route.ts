import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { revalidateTag } from "next/cache";
import { recordAll } from "@/lib/progress/record";
import { alertOnProgress } from "@/lib/dashboard/alerts";
import { dashProducts, namesOf } from "@/lib/dashboard/products";
import { recordDocuments } from "@/lib/dashboard/development";
import { noStore } from "@/lib/dashboard/request-guards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const same = (a: string, b: string) => a.length === b.length && timingSafeEqual(Buffer.from(a), Buffer.from(b));

/**
 * Vercel Cron calls this every four hours (vercel.json) with `Authorization: Bearer $CRON_SECRET`. It records
 * today's snapshot of every product's public tracker; PROGRESS_WRITE_KEY is the key the database's
 * record_progress_snapshot function checks. Pages that quote these numbers refresh right after.
 * If a product couldn't be read, the people who can sign in get one email: only the morning run
 * (no `run` in the address) sends it, so a long outage is one email a day.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  const writeKey = process.env.PROGRESS_WRITE_KEY;
  if (!secret || secret.length < 16 || !writeKey) {
    console.error("[progress] CRON_SECRET or PROGRESS_WRITE_KEY is missing; refusing to run.");
    return NextResponse.json({ ok: false, error: "Not configured." }, { status: 503, headers: noStore });
  }
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (!same(given, secret)) return NextResponse.json({ ok: false }, { status: 401, headers: noStore });

  const [results, documents] = await Promise.all([recordAll(writeKey), recordDocuments(writeKey)]);
  for (const d of documents) if (!d.ok) console.error(`[progress] ${d.source}: ${d.error}`);
  for (const r of results) if (!r.ok) console.error(`[progress] ${r.slug}: ${r.error}`);
  if (results.some((r) => r.ok && r.snapshotId !== null)) revalidateTag("progress", "max");
  const names = await dashProducts().then(namesOf).catch(() => ({}) as Record<string, string>);
  const alerted = new URL(req.url).searchParams.has("run") ? false : await alertOnProgress(results, names);
  const ok = results.every((r) => r.ok) && documents.every((d) => d.ok);
  return NextResponse.json({ ok, results, documents, alerted }, { status: ok ? 200 : 207, headers: noStore });
}
