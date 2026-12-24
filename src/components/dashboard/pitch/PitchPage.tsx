import type { ReactNode } from "react";
import { Card } from "@/components/dashboard/parts";
import { requireSession } from "@/lib/dashboard/session";
import { readPitch, type PitchState } from "@/lib/pitch/store";

const PROBLEM: Record<Exclude<PitchState["state"], "ok">, { title: string; hint: string }> = {
  empty: { title: "No decks loaded yet", hint: "The storage is set up, but nothing is in it." },
  not_set_up: { title: "The storage for pitch decks isn't set up yet", hint: "Run supabase/migrations/0013_pitch_packs.sql in the WonderApps database, then reload this page." },
  no_key: { title: "Pitch decks aren't available on this deployment", hint: "PROGRESS_WRITE_KEY isn't set, so the private database can't be read." },
  error: { title: "The decks couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};

/** The frame both pitch pages share: session check, heading, and the reason when there is nothing to show. */
export async function PitchPage({ head, children }: { head: (s: PitchState) => { title: string; intro: string; above?: ReactNode }; children: (s: PitchState) => ReactNode }) {
  await requireSession();
  const s = await readPitch();
  const h = head(s);
  return (
    <div className="grid grid-cols-1 gap-6">
      <header>
        {h.above ?? <p className="dash-eyebrow">Investors</p>}
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">{h.title}</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>{h.intro}</p>
      </header>
      {s.unreadable ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{s.unreadable} {s.unreadable === 1 ? "document" : "documents"} couldn&apos;t be shown because the stored data has an unexpected shape.</p> : null}
      {s.state === "ok" ? children(s) : <Card title={PROBLEM[s.state].title} hint={PROBLEM[s.state].hint}>{null}</Card>}
    </div>
  );
}
