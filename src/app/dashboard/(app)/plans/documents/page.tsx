import type { Metadata } from "next";
import Link from "next/link";
import { Card, Empty } from "@/components/dashboard/parts";
import { PlansPage } from "@/components/dashboard/plans/PlansPage";
import { byOrder, day } from "@/lib/plans/items";

export const metadata: Metadata = { title: "Documents" };
export const dynamic = "force-dynamic";

const CELL: Record<string, string> = { g: "Good", p: "Partly", r: "Gap" };
const KEY: Record<string, string> = { set: "set in hosting", notset: "not in hosting", unseen: "not checked" };

export default function DocumentsPage() {
  return (
    <PlansPage title="Documents." intro="The full plans and notes behind the other pages. Open one to read or edit it.">
      {(plans) => {
        const apps = byOrder(plans.businesses);
        const log = [...plans.log].sort((a, b) => b.at.localeCompare(a.at) || b.id.localeCompare(a.id));
        return (
          <>
            <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
              {byOrder(plans.documents).map((d) => (
                <li key={d.id}>
                  <Link href={`/dashboard/plans/documents/${d.id}`} className="dash-card block h-full p-5 transition-colors hover:bg-white/5">
                    <span className="text-[15px] font-semibold">{d.title}</span>
                    <span className="mt-1 block text-xs" style={{ color: "var(--d-ink-3)" }}>Last changed {day(d.updatedAt.slice(0, 10))}</span>
                  </Link>
                </li>
              ))}
            </ul>
            {plans.documents.length ? null : <Empty>No documents loaded.</Empty>}
            <Card title="Readiness check" hint="Test environment, keys, features, tests, roadmap, restoring data.">
              <div className="dash-md">
                {apps.map((b) => {
                  const r = plans.ready.find((x) => x.id === b.id);
                  return r ? (
                    <details key={b.id} className="dash-md-section">
                      <summary>{b.name}</summary>
                      <ul>{r.cells.map((c, i) => <li key={i}><strong>{CELL[c.s] ?? "Note"}:</strong> {c.t}</li>)}</ul>
                    </details>
                  ) : null;
                })}
              </div>
            </Card>
            <Card title="Keys, by name only" hint="Names and whether each is set. Never put a key's value on these pages.">
              <div className="dash-md">
                {apps.map((b) => {
                  const k = plans.keys.find((x) => x.id === b.id);
                  return k?.items.length ? (
                    <details key={b.id} className="dash-md-section">
                      <summary>{b.name} ({k.items.length})</summary>
                      <ul>{k.items.map((x) => <li key={x.n}><strong>{x.n}</strong>, {x.g}, {KEY[x.s] ?? x.s}</li>)}</ul>
                    </details>
                  ) : null;
                })}
              </div>
            </Card>
            {log.length ? <Card title="What changed"><div className="dash-md">{log.map((l) => <p key={l.id}><strong>{day(l.at)}.</strong> {l.text}</p>)}</div></Card> : null}
          </>
        );
      }}
    </PlansPage>
  );
}
