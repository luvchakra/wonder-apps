import Link from "next/link";
import { ChevronRight } from "lucide-react";
import { formatValue } from "@/lib/dashboard/format";
import { result } from "@/lib/dashboard/load";
import { TAP } from "./AppsTable";
import type { AppSnapshot } from "@/lib/dashboard/types";

const soft = { color: "var(--d-ink-3)" };
const NUMBERS = [
  { id: "visits", label: "Visits", open: "audience" },
  { id: "tools-opened", label: "Tools opened", open: "engagement" },
  { id: "tools-finished", label: "Tools finished", open: "engagement" },
  { id: "app-clicks", label: "Clicks to apps", open: "product" },
];

/** The free tools on this site for the chosen days. Visits, not people: nobody has an account here. */
export function ToolsCard({ snap, range }: { snap: AppSnapshot | undefined; range: string }) {
  if (!snap) return null;
  const top = (result(snap, "tools-finished-by", "breakdown")?.items ?? []).slice(0, 3);
  return (
    <section aria-labelledby="tools-card" className="dash-card px-4 py-4 sm:px-6">
      <Link href={`/dashboard/wonderapps?range=${range}`} className="flex items-baseline gap-2">
        <h2 id="tools-card" className="text-sm font-medium" style={{ color: "#fff" }}>Free tools</h2>
        <span className="flex-1 text-xs" style={soft}>visits, not accounts</span>
        <ChevronRight className="size-4 self-center" style={soft} aria-hidden />
      </Link>
      <dl className="mt-3 grid grid-cols-4 gap-2 sm:gap-6">
        {NUMBERS.map(({ id, label, open }) => {
          const v = result(snap, id, "stat")?.value ?? null;
          return (
            <div key={id} className="flex flex-col-reverse justify-end">
              <dt className="text-xs leading-tight" style={soft}>{label}</dt>
              <dd className="text-xl tabular-nums" style={{ color: v == null ? "var(--d-ink-3)" : "#fff" }}>{v == null ? "—" : <Link href={`/dashboard/wonderapps?range=${range}&open=${open}#${open}`} className={TAP}>{formatValue(v, "int")}</Link>}</dd>
            </div>
          );
        })}
      </dl>
      {snap.note ? <p className="mt-3 text-xs" style={soft}>{snap.note}</p> : null}
      {top.length ? <p className="mt-3 text-xs" style={{ color: "var(--d-ink-2)" }}><span style={soft}>Most used: </span>{top.map((t) => `${t.label} (${formatValue(t.value, "int")})`).join(", ")}</p> : null}
    </section>
  );
}
