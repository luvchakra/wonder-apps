import { Empty, Fold } from "@/components/dashboard/parts";
import { GoLiveFacts, ItemRow, MarketFacts } from "@/components/dashboard/plans/client";
import type { AppTab } from "@/lib/dashboard/menu";
import { day, toItems, type Item } from "@/lib/plans/items";
import type { Plans } from "@/lib/plans/schema";

const CELL: Record<string, string> = { g: "Good", p: "Partly", r: "Gap" };
const KEY: Record<string, string> = { set: "set in hosting", notset: "not in hosting", unseen: "not checked" };
const List = ({ items }: { items: Item[] }) => (items.length ? <ul className="mt-4 border-t" style={{ borderColor: "var(--d-line)" }}>{items.map((i) => <ItemRow key={`${i.collection}/${i.id}`} item={i} />)}</ul> : null);
const left = (l: Item[]) => `${l.filter((i) => i.status !== "done").length} open`;

/** One app's plan: going live, finding customers, what waits until later, and how ready it is. */
export function AppPlan({ plans, tab }: { plans: Plans; tab: AppTab }) {
  const b = plans.businesses.find((x) => x.id === tab.plan);
  if (!b) return <Empty>No plan has been loaded for this app.</Empty>;
  const own = toItems(plans).filter((i) => i.app === tab.plan);
  const [live, market, later] = [own.filter((i) => i.focus === "live"), own.filter((i) => i.focus === "market"), own.filter((i) => !i.focus && i.status !== "done" && i.collection === "tasks")];
  const ready = plans.ready.find((x) => x.id === tab.plan)?.cells ?? [];
  const keys = plans.keys.find((x) => x.id === tab.plan)?.items ?? [];
  return (
    <section className="dash-card px-5 pb-1 sm:px-6" aria-label="Plan">
      <Fold title="Going live" value={b.golive?.safe ? `${day(b.golive.safe)} · ${left(live)}` : left(live)} open><GoLiveFacts b={b} /><List items={live} /></Fold>
      <Fold title="Finding customers" value={left(market)}><MarketFacts b={b} /><List items={market} /></Fold>
      {later.length ? <Fold title="Kept for later" value={later.length}><List items={later} /></Fold> : null}
      {ready.length ? <Fold title="Readiness check" value={`${ready.filter((c) => c.s === "g").length} of ${ready.length} good`}><ul className="grid gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}>{ready.map((c, i) => <li key={i}><strong style={{ color: "#fff" }}>{CELL[c.s] ?? "Note"}:</strong> {c.t}</li>)}</ul></Fold> : null}
      {keys.length ? <Fold title="Keys, by name only" value={keys.length}><ul className="grid gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}>{keys.map((k) => <li key={k.n} className="break-words"><strong style={{ color: "#fff" }}>{k.n}</strong>, {k.g}, {KEY[k.s] ?? k.s}</li>)}</ul></Fold> : null}
    </section>
  );
}
