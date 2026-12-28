import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { Emails } from "@/components/dashboard/emails/client";
import { Inboxes } from "@/components/dashboard/emails/Inboxes";
import { dashboardConfig } from "@/lib/dashboard/config";
import { appTab } from "@/lib/dashboard/menu";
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
export default async function EmailsPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  await requireSession();
  const tab = appTab((await searchParams).app);
  const s = await readEmails();
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="Emails to you" note="Change an address and the next email goes there. Empty the box to stop an email." />
      {s.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{s.unreadable} {s.unreadable === 1 ? "email isn't" : "emails aren't"} shown because the app described {s.unreadable === 1 ? "it" : "them"} wrongly.</p> : null}
      {s.state === "ok" && !tab ? <Inboxes rows={s.rows} /> : null}
      {s.state === "ok" ? <Emails key={tab?.key} only={tab?.plan} rows={s.rows} since={s.since} timeZone={dashboardConfig.timeZone()} /> : <Card title={PROBLEM[s.state].title} hint={PROBLEM[s.state].hint}>{null}</Card>}
    </div>
  );
}
