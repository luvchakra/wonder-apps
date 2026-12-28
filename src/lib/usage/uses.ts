import type { SiteUsage } from "@/lib/dashboard/types";
import { APP_HOSTS, pageName } from "./events";

/**
 * How the free tools were used, worked out from daily totals: people who used the same tool on the same kind of device
 * and came from the same kind of website are one group. A group is not a person.
 */
export type UseRow = Omit<SiteUsage["rows"][number], "kind"> & { kind: string };
export type Group = { device: string; source: string; opened: number; saved: number; failed: number };
export type ToolUse = { day: string; tool: string; uses: number; saved: number; failed: number; groups: Group[]; after: string[]; apps: string[] };

const STEPS = { file: "opened", done: "saved", failed: "failed" } as const;
const appName = (slug: string) => Object.values(APP_HOSTS).find((a) => a.slug === slug)?.name ?? slug;

/** What counts towards the use of a tool, as opposed to a page view or a visit. */
export const isToolRow = (r: { kind: string; detail: string }) => r.kind in STEPS || r.kind === "next" || (r.kind === "click" && r.detail.startsWith("/tools/"));

/** One entry per day and tool, newest day first, then the most used. */
export function toolUses(rows: UseRow[]): ToolUse[] {
  const by = new Map<string, ToolUse>();
  for (const r of rows) {
    if (!r.n || !isToolRow(r)) continue;
    const page = r.kind === "click" ? r.detail : r.name;
    const key = `${r.day}|${page}`;
    const use = by.get(key) ?? { day: r.day, tool: pageName(page), uses: 0, saved: 0, failed: 0, groups: [], after: [], apps: [] };
    by.set(key, use);
    if (r.kind === "click") use.apps.push(appName(r.name));
    else if (r.kind === "next") use.after.push(pageName(r.detail));
    else {
      const [device = "", source = ""] = r.detail.split("|");
      let group = use.groups.find((g) => g.device === device && g.source === source);
      if (!group) use.groups.push((group = { device, source, opened: 0, saved: 0, failed: 0 }));
      group[STEPS[r.kind as keyof typeof STEPS]] += r.n;
    }
  }
  for (const use of by.values()) {
    const sum = (k: "opened" | "saved" | "failed") => use.groups.reduce((s, g) => s + g[k], 0);
    // Some tools need no file, such as the QR code one: their only step is the saved result.
    use.uses = Math.max(sum("opened"), sum("saved"));
    use.saved = sum("saved");
    use.failed = sum("failed");
  }
  return [...by.values()].filter((u) => u.groups.length).sort((a, b) => b.day.localeCompare(a.day) || b.uses - a.uses || a.tool.localeCompare(b.tool));
}

/** How far a group got, in words. */
export function outcome(g: Group): string {
  const { opened, saved, failed } = g;
  if (opened > 1 || saved > 1 || failed > 1)
    return `${[opened && `${opened} opened a file`, saved ? `${saved} saved a result` : "no result saved yet", failed && `${failed} saw an error`].filter(Boolean).join(", ")}.`;
  const error = failed ? " The tool showed an error." : "";
  if (saved) return `${opened ? "Opened a file and saved the result." : "Saved the result."}${error}`;
  return opened ? `Opened a file.${error} No result saved yet.` : error.trim();
}

const DEVICE: Record<string, string> = { Phone: "On a phone", Tablet: "On a tablet", Computer: "On a computer" };

/** Device and origin in words; empty for uses counted before those were kept. */
export function origin(g: Group): string {
  const from = !g.source ? "" : g.source === "Direct or unknown" ? "came directly, or from an app that doesn't say" : g.source === "Our own apps" ? "came from one of our own apps" : g.source === "Other websites" ? "came from another website" : g.source === "Other search engines" ? "came from another search engine" : g.source === "AI assistants" ? "came from an AI assistant" : `came from ${g.source}`;
  return DEVICE[g.device] ? `${DEVICE[g.device]}${from ? `, ${from}` : ""}.` : "";
}
