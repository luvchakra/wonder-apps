import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { clientIp, limited, noStore, sameOrigin } from "@/lib/dashboard/request-guards";
import { getSession } from "@/lib/dashboard/session";
import { change } from "@/lib/promotions/schema";
import { cleanPassword, sendOne, sendTest, tryMailbox } from "@/lib/promotions/send";
import { addNoContact, readPromotions, saveBrand, saveMailbox, saveSending, saveWording } from "@/lib/promotions/store";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

const reply = (body: object, status = 200) => NextResponse.json(body, { status, headers: noStore });
const HOUR = 60 * 60_000;

/** Admin only: the promotional mailbox, branding, wording, and one email at a time. Never answers with the password. */
export async function POST(req: Request) {
  const session = await getSession();
  if (!session) return reply({ ok: false, error: "Not signed in." }, 401);
  if (!sameOrigin(req)) return reply({ ok: false }, 403);
  const who = `${session.email}:${clientIp(req)}`;
  if (limited(`promo:${who}`, 400, HOUR)) return reply({ ok: false, error: "Too many changes. Try again later." }, 429);

  const parsed = change.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return reply({ ok: false, error: parsed.error.issues.at(0)?.message ?? "That isn't valid." }, 400);
  const c = parsed.data;
  const saved = (r: Awaited<ReturnType<typeof saveBrand>>) => reply(r.ok ? r : { ok: false, error: r.error }, r.ok ? 200 : r.status);

  try {
    switch (c.action) {
      case "mailbox": {
        const { state } = await readPromotions();
        if (state !== "ok") return reply({ ok: false, error: "The password can't be stored right now. Nothing was saved." }, 503);
        if (limited(`promo-mailbox:${who}`, 10, HOUR)) return reply({ ok: false, error: "Too many tries. Wait an hour, so Google doesn't lock the mailbox." }, 429);
        const password = cleanPassword(c.password);
        if (!/^[a-z]{16}$/i.test(password)) return reply({ ok: false, error: "An app password is 16 letters. This isn't one; the mailbox's normal password doesn't work here." }, 400);
        const t = await tryMailbox(c.address, password);
        if (!t.ok) return reply({ ok: false, error: t.refused ? "Google refused that address and app password. Nothing was saved. Check that both belong to the same mailbox." : "Google's mail server didn't answer. Nothing was saved; try again in a minute." }, 400);
        return saved(await saveMailbox(c.address, password, c.version, session.email));
      }
      case "sending":
        return saved(await saveSending({ daily: c.daily, copyTo: c.copyTo }, c.version, session.email));
      case "brand":
        return saved(await saveBrand(c.app, c.brand, c.version, session.email));
      case "wording": {
        const id = c.id ?? randomBytes(5).toString("hex");
        const r = await saveWording(id, c.wording, c.id ? c.version : 0, session.email);
        return r.ok ? reply({ ok: true, id }) : saved(r);
      }
      case "no_contact":
        return reply({ ok: true, added: await addNoContact(c.addresses, session.email) });
      case "test": {
        if (limited(`promo-test:${who}`, 20, HOUR)) return reply({ ok: false, error: "Too many tests. Try again later." }, 429);
        const r = await sendTest(c.id, session.email);
        return reply({ ok: r.outcome === "sent", ...r, to: session.email });
      }
      case "send": {
        const r = await sendOne(c, session.email);
        return reply({ ok: r.outcome === "sent", ...r });
      }
    }
  } catch {
    // The database didn't answer. Nothing leaves before a send is reserved, so this one wasn't sent.
    console.error(`[promotions] ${c.action} failed`);
    return reply({ ok: false, outcome: "stopped", error: "The database didn't answer, so this wasn't done. Try again." }, 502);
  }
}
