import Link from "next/link";
import { appColor } from "@/lib/dashboard/colors";
import { formatValue } from "@/lib/dashboard/format";
import { result } from "@/lib/dashboard/load";
import { APP_TABS } from "@/lib/dashboard/menu";
import { countsOwnAccounts, OWN_ACCOUNTS_NOTE } from "@/lib/dashboard/own-accounts";
import { PORTFOLIO_KEYS, type Rollup } from "@/lib/dashboard/portfolio";
import type { AppSnapshot } from "@/lib/dashboard/types";
import type { PlansState } from "@/lib/plans/store";
import { summarize } from "@/lib/plans/ticket-summary";
import { appView, versionName, type AppId } from "@/lib/releases/model";
import type { ReleasesState } from "@/lib/releases/store";

const soft = { color: "var(--d-ink-3)" };
const line = { borderColor: "var(--d-line)" };

/** Every app in one row: its people, its open tickets and the version that is live. A dash is "not known", never zero. */
export function AppsTable({ snaps, roll, plans, releases, range }: { snaps: Record<string, AppSnapshot>; roll: Rollup | null; plans: PlansState; releases: ReleasesState; range: string }) {
  const rows = [{ key: "wonderapps", name: "WonderApps", plan: "hub" }, ...APP_TABS].map((t) => {
    const snap = snaps[t.key];
    const keys = PORTFOLIO_KEYS[t.key] ?? {};
    const stat = (id?: string) => (id ? result(snap, id, "stat")?.value ?? null : null);
    const mine = summarize(plans.plans.issues.filter((i) => i.app === t.plan), []);
    const live = releases.state === "ok" ? appView(releases.changes, t.plan as AppId).live : undefined;
    return {
      ...t,
      numbers: [stat(keys.users), stat(keys.newUsers), stat(keys.mau), plans.state === "ok" ? mine.open : null],
      notes: [
        t.key === "wonderapps" ? "No accounts here" : "",
        mine.you.length ? `${mine.you.length} need${mine.you.length === 1 ? "s" : ""} you` : "",
        live ? `${versionName(live)} live` : "",
        snap?.failed || snap?.status === "unreachable" ? "Couldn't be reached" : "",
        countsOwnAccounts(snap) ? OWN_ACCOUNTS_NOTE : "",
        snap?.status === "not_configured" ? "Numbers not connected yet" : "",
      ].filter(Boolean),
    };
  });
  const open = plans.state === "ok" ? summarize(plans.plans.issues, []).open : null;
  const cell = "py-2.5 pl-2 text-right align-top tabular-nums sm:pl-6";
  return (
    <section aria-label="Apps" className="dash-card px-4 pb-1 pt-4 sm:px-6">
      <table className="w-full text-left text-sm">
        <thead><tr className="text-xs" style={soft}><th scope="col" className="pb-2 font-normal">App</th>{["Users", "New", "Active", "Tickets"].map((h) => <th key={h} scope="col" className="pb-2 pl-2 text-right font-normal sm:pl-6">{h}</th>)}</tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.key} className="border-t" style={line}>
              <th scope="row" className="py-2.5 font-normal">
                <Link href={`/dashboard/${r.key}?range=${range}`} className="block">
                  <span className="flex items-center gap-2 font-medium" style={{ color: "#fff" }}><span className="size-2 shrink-0 rounded-full" style={{ background: appColor(r.key) }} aria-hidden />{r.name}</span>
                  {r.notes.length ? <span className="mt-0.5 block text-xs" style={soft}>{r.notes.join(" · ")}</span> : null}
                </Link>
              </th>
              {r.numbers.map((v, i) => <td key={i} className={cell} style={{ color: v == null ? "var(--d-ink-3)" : "var(--d-ink-2)" }}>{v == null ? "—" : i === 3 ? <Link href={`/dashboard/tickets?app=${r.plan}`}>{v}</Link> : formatValue(v, "int")}</td>)}
            </tr>
          ))}
          <tr className="border-t font-medium" style={{ ...line, color: "#fff" }}>
            <th scope="row" className="py-2.5 font-medium">All</th>
            {[roll?.users, roll?.newUsers, roll?.mau, open].map((v, i) => <td key={i} className={cell}>{v == null ? "—" : formatValue(v, "int")}</td>)}
          </tr>
        </tbody>
      </table>
    </section>
  );
}
