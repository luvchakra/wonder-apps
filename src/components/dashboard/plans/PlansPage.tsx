import type { ReactNode } from "react";
import { Card } from "@/components/dashboard/parts";
import { requireSession } from "@/lib/dashboard/session";
import { readPlans, type PlansState } from "@/lib/plans/store";
import type { Plans } from "@/lib/plans/schema";
import { ImportForm, PlanTabs } from "./client";

const PROBLEM: Record<Exclude<PlansState["state"], "ok">, { title: string; hint: string }> = {
  empty: { title: "No plans loaded yet", hint: "Choose the plans file you were given. It is stored in the private database, not in the site's code." },
  not_set_up: { title: "The plans storage isn't set up yet", hint: "Run supabase/migrations/0007_plans.sql in the WonderApps database, then reload this page." },
  no_key: { title: "Plans aren't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  error: { title: "The plans couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};

/** The frame every plans and tickets page shares: session check, tabs (plans only), and the reason when there is nothing to show. */
export async function PlansPage({ title, intro, section = "Plans", children }: { title: string; intro: string; section?: "Plans" | "Tickets"; children: (plans: Plans) => ReactNode }) {
  await requireSession();
  const { state, plans, unreadable } = await readPlans();
  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="dash-rise">
        <p className="dash-eyebrow">{section}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{title}</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>{intro}</p>
      </header>
      {section === "Plans" ? <PlanTabs /> : null}
      {unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{unreadable} {unreadable === 1 ? "record" : "records"} couldn&apos;t be shown because the stored data has an unexpected shape.</p> : null}
      {state === "ok" ? children(plans) : <Card title={PROBLEM[state].title} hint={PROBLEM[state].hint}>{state === "empty" ? <ImportForm /> : null}</Card>}
    </div>
  );
}
