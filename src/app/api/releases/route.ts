import { NextResponse } from "next/server";
import { clientIp, limited, noStore } from "@/lib/dashboard/request-guards";
import { PR_ACTIONS, report } from "@/lib/releases/model";
import { callerOf } from "@/lib/releases/oidc";
import { handleReport } from "@/lib/releases/service";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_BODY = 200_000;
const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: noStore });

/** The release pipeline reports here. Only a signed run of one of the apps' own workflows is let in (oidc.ts). Logs never hold what was sent. */
export async function POST(req: Request) {
  if (limited(`releases:${clientIp(req)}`, 300, 10 * 60_000)) return reply(429, { ok: false });
  let caller;
  try {
    caller = await callerOf(req.headers.get("authorization"));
  } catch {
    console.error("[releases] the signing keys couldn't be read");
    return reply(503, { ok: false, error: "Try again." });
  }
  if (!caller) return reply(401, { ok: false });

  const raw = await req.text();
  if (raw.length > MAX_BODY) return reply(413, { ok: false, error: "Too large." });
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, error: "Malformed request." });
  }
  const parsed = report.safeParse(input);
  if (!parsed.success) return reply(400, { ok: false, error: `Not a valid report: ${parsed.error.issues[0].path.join(".")}` });
  const r = parsed.data;
  // Code in a pull request isn't accepted yet, so it may only speak about its own checks.
  const forPr = PR_ACTIONS.includes(r.action);
  if (caller.pr === null ? forPr : !forPr || !("pr" in r) || r.pr !== caller.pr) return reply(403, { ok: false, error: "Not allowed from here." });

  try {
    const { status, body } = await handleReport(caller.app, r);
    return reply(status, body);
  } catch {
    console.error(`[releases] ${caller.app} ${r.action} failed`);
    return reply(502, { ok: false, error: "Not saved. Try again." });
  }
}
