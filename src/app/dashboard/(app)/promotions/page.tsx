import type { Metadata } from "next";
import { Card } from "@/components/dashboard/parts";
import { Promotions } from "@/components/dashboard/promotions/client";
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
  const s = await readPromotions();
  return (
    <div className="grid grid-cols-1 gap-6">
      <header>
        <p className="dash-eyebrow">Email</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Promotions.</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>
          Promotional emails for every app, from one mailbox. Pick the app and the email takes its sender name, logo and colour. Nothing goes out until you press Send.
        </p>
      </header>
      {s.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{s.unreadable} saved {s.unreadable === 1 ? "record" : "records"} couldn&apos;t be shown because the stored data has an unexpected shape.</p> : null}
      {s.state === "ok" ? (
        <Promotions mailbox={s.mailbox} brands={s.brands} emails={s.emails} history={s.history} me={session.email} startApp={APPS.find((a) => a.id === app)?.id} />
      ) : (
        <Card title={PROBLEM[s.state].title} hint={PROBLEM[s.state].hint}>{null}</Card>
      )}
    </div>
  );
}
