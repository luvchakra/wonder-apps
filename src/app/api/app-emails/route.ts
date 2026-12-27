import { NextResponse } from "next/server";
import { clientIp, limited, noStore } from "@/lib/dashboard/request-guards";
import { appCall } from "@/lib/emails/kinds";
import { listFor, sendFor } from "@/lib/emails/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const reply = (status: number, body: object) => NextResponse.json(body, { status, headers: noStore });

/**
 * Our other apps ask here where their emails to the founder go (docs/dashboard/README.md, Emails). Each has its own
 * key, of which only the SHA-256 is stored, and reaches only its own emails. It can never set an address that the
 * founder has typed. An app that gets no answer uses its own setting.
 */
export async function POST(req: Request) {
  const key = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  if (key.length < 32 || key.length > 200) return reply(401, { ok: false });
  // Only wrong keys count towards the limit: a busy app must always get its answer.
  const ip = clientIp(req);
  const raw = await req.text();
  if (raw.length > 60_000) return reply(413, { ok: false, error: "Too large." });
  let input: unknown;
  try {
    input = JSON.parse(raw);
  } catch {
    return reply(400, { ok: false, error: "Malformed request." });
  }
  const parsed = appCall.safeParse(input);
  if (!parsed.success) return reply(400, { ok: false, error: "Send either {\"send\": id} or {\"emails\": [...]}.", issues: parsed.error.issues.slice(0, 5) });
  try {
    if ("send" in parsed.data) {
      const r = await sendFor(key, parsed.data.send);
      if (!r) return refused(ip);
      return r.to ? reply(200, { ok: true, to: r.to }) : reply(404, { ok: false, error: "This email isn't on the app's list." });
    }
    const app = await listFor(key, parsed.data.emails);
    return app ? reply(200, { ok: true, app, listed: parsed.data.emails.length }) : refused(ip);
  } catch {
    console.error("[emails] the database didn't answer an app");
    return reply(502, { ok: false });
  }
}

function refused(ip: string) {
  if (limited(`app-emails:${ip}`, 20, 10 * 60_000)) return reply(429, { ok: false });
  return reply(401, { ok: false });
}
