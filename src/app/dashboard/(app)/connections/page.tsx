import { SheetUpload, StoredSheets } from "@/components/dashboard/connections/client";
import { Card } from "@/components/dashboard/parts";
import { readStoredSheets, type SheetsState } from "@/lib/connections/store";
import { requireSession } from "@/lib/dashboard/session";

export const dynamic = "force-dynamic";

const PROBLEM: Record<Exclude<SheetsState["state"], "ok">, { title: string; hint: string }> = {
  no_key: { title: "Connections isn't available on this deployment", hint: "PROGRESS_WRITE_KEY or CONNECTIONS_KEY_SECRET isn't set, so nothing can be stored safely." },
  not_set_up: { title: "The storage isn't set up yet", hint: "Run supabase/migrations/0008_connection_secrets.sql in the WonderApps database, then reload this page." },
  error: { title: "Connections couldn't be read", hint: "The database didn't answer. Nothing is lost; reload in a minute." },
};

export default async function ConnectionsPage() {
  await requireSession();
  const { state, sheets } = await readStoredSheets();
  return (
    <div className="grid grid-cols-1 gap-6">
      <header className="dash-rise">
        <p className="dash-eyebrow">Connections</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">Upload your sheet.</h1>
        <p className="mt-2 max-w-2xl text-[15px]" style={{ color: "var(--d-ink-2)" }}>
          The platforms each app uses, their links and their logins will live here. Start with your spreadsheet: it is encrypted before it is stored, and you choose what stays readable.
        </p>
      </header>
      {state === "ok" ? (
        <>
          <SheetUpload />
          {sheets.length ? <StoredSheets sheets={sheets} /> : null}
        </>
      ) : (
        <Card title={PROBLEM[state].title} hint={PROBLEM[state].hint}>{null}</Card>
      )}
    </div>
  );
}
