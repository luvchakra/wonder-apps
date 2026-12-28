import "server-only";
import { restRpc } from "@/lib/content/supabase";
import { dashboardConfig } from "@/lib/dashboard/config";
import { sendMail } from "@/lib/dashboard/mail";
import type { SiteUsage } from "@/lib/dashboard/types";
import { addDays, zonedDate } from "@/lib/dashboard/window";
import { countSent } from "@/lib/emails/store";
import { MEMBER_APPS, readApp } from "@/lib/marketing/members-store";
import { memberCounts, newAccounts, newToolUses, NOTICE_DAYS, sameCounts, toolCounts, type Counts } from "./changes";
import { newAccountsEmail, toolUseEmail } from "./email";

type Outcome = "first" | "nothing" | "sent" | "off" | "not_connected" | "not_recorded" | "failed";
type Watched = {
  id: string;
  kind: "accounts" | "tools";
  read: (from: string) => Promise<Counts | "not_connected" | "not_recorded" | null>;
  /** The email about what was added since the last check, or null when nothing was. */
  email: (seen: Counts, now: Counts, since: Date) => { subject: string; html: string; text: string } | null;
};

/**
 * Compares today's totals with those of the last check and emails what was added. The first look at anything only
 * notes where it stands. The totals are noted after the email has left, so a failed send is tried again next time;
 * a repeat carries the same message id and shows as one email.
 */
export async function runNotices(to: Record<"accounts" | "tools", string[]>, now = new Date()): Promise<Record<string, Outcome>> {
  const write_key = process.env.PROGRESS_WRITE_KEY || "";
  const timeZone = dashboardConfig.timeZone();
  const today = zonedDate(now, timeZone);
  const from = addDays(today, -NOTICE_DAYS);
  const opts = { now, timeZone, origin: dashboardConfig.origin() };
  const watched: Watched[] = [
    ...MEMBER_APPS.map(
      (a): Watched => ({
        id: `accounts-${a.id}`,
        kind: "accounts",
        read: async (f) => {
          const r = await readApp(a.id);
          if (r.rows) return memberCounts(r.rows, f);
          if (r.problem === "not_connected" || r.problem === "not_recorded") return r.problem;
          return null;
        },
        email: (seen, counts) => {
          const added = newAccounts(seen, counts, from);
          return added.length ? newAccountsEmail(a.name, { ...opts, added }) : null;
        },
      }),
    ),
    {
      id: "tools",
      kind: "tools",
      read: async (f) => toolCounts((await restRpc<SiteUsage>("site_usage", { write_key, p_from: f, p_to: today })).rows, f),
      email: (seen, counts, since) => {
        const news = newToolUses(seen, counts, from, today);
        return news.length ? toolUseEmail({ ...opts, news, since }) : null;
      },
    },
  ];

  const seen = new Map((await restRpc<{ id: string; counts: Counts; at: string }[]>("notices_seen_read", { write_key })).map((s) => [s.id, s]));
  const found = await Promise.all(watched.map((w) => w.read(from).catch(() => null)));
  const out: Record<string, Outcome> = {};
  // One at a time, because the mailbox may refuse many connections at once.
  for (const [i, w] of watched.entries()) {
    const counts = found[i];
    if (counts === null || typeof counts === "string") {
      out[w.id] = counts ?? "failed";
      continue;
    }
    const last = seen.get(w.id);
    const store = () => restRpc("notices_seen_store", { write_key, p_id: w.id, p_counts: counts });
    try {
      const email = last ? w.email(last.counts, counts, new Date(last.at)) : null;
      // Switched off: the totals are still noted, so switching it on again doesn't report the past.
      const off = !to[w.kind].length;
      if (last && email && !off) {
        const total = Object.values(counts).reduce((s, n) => s + n, 0);
        const sent = await sendMail({ to: to[w.kind], ...email, messageKey: `notice-${w.id}-${Date.parse(last.at)}-${total}` });
        if (!sent.ok) throw new Error(`send failed: ${sent.reason}`);
        await countSent(w.kind);
      }
      // The tools' email says since when, so for them every check is noted.
      if (!last || w.id === "tools" || !sameCounts(last.counts, counts)) await store();
      out[w.id] = !last ? "first" : email ? (off ? "off" : "sent") : "nothing";
    } catch (e) {
      console.error(`[notices] ${w.id}:`, e instanceof Error ? e.message : e);
      out[w.id] = "failed";
    }
  }
  return out;
}
