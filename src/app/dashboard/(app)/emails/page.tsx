import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { Emails } from "@/components/dashboard/emails/client";
import { dashboardConfig } from "@/lib/dashboard/config";
import { requireSession } from "@/lib/dashboard/session";
import { readEmails, type EmailsState } from "@/lib/emails/store";

export const metadata: Metadata = { title: "Emails" };
export const dynamic = "force-dynamic";

const PROBLEM: Record<Exclude<EmailsState["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Emails aren't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  not_set_up: { title: "The storage for email addresses isn't set up yet", hint: "Run supabase/migrations/0024_email_routes.sql in the WonderApps database, then reload this page." },
  error: { title: "The email addresses couldn't be read", hint: "The database didn't answer. Emails still go where they went before; reload in a minute." },
};

/** Every kind of email the apps send the founder, with the address each goes to. */
export default async function EmailsPage() {
  await requireSession();
  const s = await readEmails();
  return (
    <div className="grid grid-cols-1 gap-6">
      <header>
        <p className="dash-eyebrow">Emails to you</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Emails.</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>
          Change an address and the next email goes there. Empty the box to stop an email.
        </p>
      </header>
      {s.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{s.unreadable} {s.unreadable === 1 ? "email isn't" : "emails aren't"} shown because the app described {s.unreadable === 1 ? "it" : "them"} wrongly.</p> : null}
      {s.state === "ok" ? <Emails rows={s.rows} since={s.since} timeZone={dashboardConfig.timeZone()} /> : <Card title={PROBLEM[s.state].title} hint={PROBLEM[s.state].hint}>{null}</Card>}
    </div>
  );
}
