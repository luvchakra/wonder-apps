import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { PageHead } from "@/components/dashboard/PageHead";
import { Promotions } from "@/components/dashboard/promotions/client";
import { appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";
import { APPS } from "@/lib/promotions/schema";
import { readPromotions, type PromoState } from "@/lib/promotions/store";

export const metadata: Metadata = { title: "Promotions" };
export const dynamic = "force-dynamic";

const PROBLEM: Record<Exclude<PromoState["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Promotions aren't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  no_vault: { title: "Promotions aren't available on this deployment", hint: "CONNECTIONS_KEY_SECRET isn't set, so the mailbox's password can't be stored safely." },
  not_set_up: { title: "The storage for promotions isn't set up yet", hint: "Run supabase/migrations/0016_promotions.sql in the WonderApps database, then reload this page." },
  error: { title: "Promotions couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};

/** Promotional email for every app from one mailbox, each with its own name, logo and colour. */
export default async function PromotionsPage({ searchParams }: { searchParams: Promise<{ app?: string }> }) {
  const { app } = await searchParams;
  const session = await requireSession();
  const tab = appTab(app);
  const s = await readPromotions();
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="Promotions" note="One mailbox for every app. Nothing goes out until you press Send." />
      {s.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{s.unreadable} saved {s.unreadable === 1 ? "record" : "records"} couldn&apos;t be shown because the stored data has an unexpected shape.</p> : null}
      {s.state === "ok" ? (
        <Promotions mailbox={s.mailbox} brands={s.brands} emails={s.emails} history={s.history} me={session.email} startApp={APPS.find((a) => a.id === app)?.id} only={!!tab} key={tab?.key} />
      ) : (
        <Card title={PROBLEM[s.state].title} hint={PROBLEM[s.state].hint}>{null}</Card>
      )}
    </div>
  );
}
