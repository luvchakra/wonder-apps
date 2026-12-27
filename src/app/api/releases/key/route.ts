import { NextResponse } from "next/server";
import { z } from "zod";
import { clientIp, limited, noStore } from "@/lib/dashboard/request-guards";
import { handOver } from "@/lib/releases/hosting";
import { APPS, type AppId } from "@/lib/releases/model";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const body = z.strictObject({
  app: z.enum(Object.keys(APPS).filter((a) => a !== "hub") as [AppId, ...AppId[]]),
  team: z.string().regex(/^team_[A-Za-z0-9]{10,60}$/),
  key: z.string().max(400),
});
const reply = (status: number, answer: object) => NextResponse.json(answer, { status, headers: noStore });

/**
 * An app's own project hands over the hosting key behind its Roll back button, so nobody has to copy it. The key
 * is its own proof: it is kept only when it opens the project behind that app's live address and nothing else.
 * It is never logged or sent back.
 */
export async function POST(req: Request) {
  if (limited(`release-key:${clientIp(req)}`, 10, 10 * 60_000)) return reply(429, { ok: false, error: "Too many tries. Wait ten minutes." });
  const raw = await req.text();
  if (raw.length > 2000) return reply(413, { ok: false, error: "Too large." });
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, error: "Malformed request." });
  }
  const parsed = body.safeParse(input);
  if (!parsed.success) return reply(400, { ok: false, error: "Send app, team and key." });
  const { app, team, key } = parsed.data;
  try {
    const r = await handOver(app, team, key);
    console.log(`[releases] ${app} rollback key ${r.ok ? "saved" : `refused: ${r.error}`}`);
    return reply(r.ok ? 200 : 400, r);
  } catch {
    console.error(`[releases] ${app} rollback key: Vercel didn't answer`);
    return reply(502, { ok: false, error: "The check failed: Vercel didn't answer. Try again." });
  }
}
