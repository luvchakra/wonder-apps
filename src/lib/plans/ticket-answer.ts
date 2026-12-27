import "server-only";
import { z } from "zod";
import { dashboardConfig } from "@/lib/dashboard/config";
import { signToken, verifyToken } from "@/lib/dashboard/tokens";
import { routesFor } from "@/lib/emails/store";
import { addComment, readPlans } from "./store";
import { answerText, questionKey, questionOf, type Answer } from "./ticket-question";
import { commentsOf, type Ticket } from "./tickets";

/**
 * Answers given from the ticket email, without signing in. The link's signed token opens one ticket
 * for two weeks and can only add an answer or comment to it. It stops working when its address is no
 * longer the ticket email's (/dashboard/emails) or DASHBOARD_SESSION_VERSION changes. Opening a link records nothing:
 * mail scanners open links too.
 */
const TTL_S = 14 * 24 * 60 * 60;
export const MAX_NOTE = 2000;

export const ticketToken = (t: Ticket, email: string) => signToken("ticket", { sub: email.toLowerCase(), sv: dashboardConfig.sessionVersion(), id: t.id, q: questionKey(t) }, TTL_S);

async function claimsOf(token: string | null | undefined): Promise<{ id: string; email: string; q: string } | null> {
  const c = verifyToken("ticket", token);
  if (!c || typeof c.id !== "string" || typeof c.sub !== "string" || c.sv !== dashboardConfig.sessionVersion()) return null;
  if (!(await routesFor("tickets")).tickets.to.includes(c.sub)) return null;
  return { id: c.id, email: c.sub, q: String(c.q ?? "") };
}

export type Problem = "expired" | "unread" | "missing" | "changed" | "empty" | "failed";
export const PROBLEM: Record<Problem, string> = {
  expired: "This link no longer works. Use the one in your latest ticket email.",
  unread: "The tickets couldn’t be read just now. Try again in a minute.",
  missing: "This ticket isn’t here any more.",
  changed: "Nothing was saved, because this ticket changed after you opened it. Read it again, then answer.",
  empty: "Write a comment first.",
  failed: "That wasn’t saved. Go back and try again.",
};

export async function openTicket(token: string | null | undefined): Promise<{ ticket: Ticket; email: string; q: string; appName: string } | { problem: Problem }> {
  const c = await claimsOf(token);
  if (!c) return { problem: "expired" };
  const { state, plans } = await readPlans();
  if (state !== "ok") return { problem: "unread" };
  const ticket = plans.issues.find((x) => x.id === c.id);
  if (!ticket) return { problem: "missing" };
  const appName = ticket.app === "hub" ? "Shared" : (plans.businesses.find((b) => b.id === ticket.app)?.name ?? ticket.app);
  return { ticket, email: c.email, q: c.q, appName };
}

const input = z.object({ t: z.string().max(2048), answer: z.enum(["approve", "reject", "comment"]), note: z.string().trim().max(MAX_NOTE).default(""), q: z.string().max(40).optional() });

/** `q` names the wording the person was looking at: the page sends its own, the email's is in the token. */
export async function recordAnswer(raw: unknown): Promise<{ ok: true; answer: Answer; id: string } | { ok: false; problem: Problem }> {
  const parsed = input.safeParse(raw);
  if (!parsed.success) return { ok: false, problem: "failed" };
  const { t: token, answer, note, q } = parsed.data;
  const o = await openTicket(token);
  if ("problem" in o) return { ok: false, problem: o.problem };
  if (answer === "comment" && !note) return { ok: false, problem: "empty" };
  if (answer !== "comment" && (!questionOf(o.ticket) || questionKey(o.ticket) !== (q ?? o.q))) return { ok: false, problem: "changed" };
  const text = answerText(o.ticket, answer, note);
  const last = commentsOf(o.ticket).at(-1);
  // A double tap or a resent form is one answer.
  if (last?.text !== text) {
    const r = await addComment({ id: o.ticket.id, text }, `${o.email} (from the ticket email)`);
    if (!r.ok) return { ok: false, problem: "failed" };
  }
  return { ok: true, answer, id: o.ticket.id };
}
