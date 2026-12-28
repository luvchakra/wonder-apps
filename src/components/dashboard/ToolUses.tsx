import { restRpc } from "@/lib/content/supabase";
import type { SiteUsage, Window } from "@/lib/dashboard/types";
import { zonedDate } from "@/lib/dashboard/window";
import { origin, outcome, toolUses, type ToolUse } from "@/lib/usage/uses";
import { Card } from "./parts";

const SHOWN = 10;
const dayLabel = (day: string) => new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${day}T00:00:00Z`));
const unique = (l: string[]) => [...new Set(l)].join(", ");

function Line({ u }: { u: ToolUse }) {
  return (
    <details className="border-t border-white/10 py-2.5 text-sm">
      <summary className="cursor-pointer">
        <span style={{ color: "#8c8b84" }}>{dayLabel(u.day)}</span> <span className="font-medium">{u.tool}</span>{" "}
        <span style={{ color: "#c3c2b7" }}>
          used {u.uses}, saved {u.saved}
          {u.failed ? `, errors ${u.failed}` : ""}
        </span>
      </summary>
      <ul className="mt-2 grid grid-cols-1 gap-1 pl-4 text-xs leading-relaxed" style={{ color: "#c3c2b7" }}>
        {u.groups.map((g) => (
          <li key={`${g.device}|${g.source}`}>
            {outcome(g)} {origin(g)}
          </li>
        ))}
        {u.after.length ? <li>Used in the same visit after: {unique(u.after)}</li> : null}
        {u.apps.length ? <li>Went on to: {unique(u.apps)}</li> : null}
      </ul>
    </details>
  );
}

/** Each tool used on each day, one line each, with how far people got and where they came from folded away. */
export async function ToolUses({ w }: { w: Window }) {
  const usage = await restRpc<SiteUsage>("site_usage", { write_key: process.env.PROGRESS_WRITE_KEY ?? "", p_from: zonedDate(w.start, w.tz), p_to: zonedDate(new Date(w.end.getTime() - 1), w.tz) }).catch(() => null);
  const uses = usage ? toolUses(usage.rows) : [];
  return (
    <Card title="Tool use, day by day" hint="Daily totals, not people. Press a line for how far it got, the device and where they came from.">
      {uses.length ? (
        <div>
          {uses.slice(0, SHOWN).map((u) => <Line key={`${u.day}${u.tool}`} u={u} />)}
          {uses.length > SHOWN ? (
            <details className="border-t border-white/10 py-2.5 text-sm">
              <summary className="cursor-pointer" style={{ color: "#c3c2b7" }}>Show {uses.length - SHOWN} more</summary>
              <div className="mt-2">{uses.slice(SHOWN).map((u) => <Line key={`${u.day}${u.tool}`} u={u} />)}</div>
            </details>
          ) : null}
        </div>
      ) : (
        <p className="text-sm" style={{ color: "#c3c2b7" }}>{usage ? "No tool was used in this period." : "The tool use couldn't be read just now."}</p>
      )}
    </Card>
  );
}
