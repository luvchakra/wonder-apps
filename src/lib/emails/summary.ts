import { CATEGORIES, type Category } from "./kinds";
import type { EmailRow } from "./store";

type Line = { category: Category; title: string; names: string[]; /** Why these can't simply be moved here. */ note?: string };
export type Inbox = { address: string; count: number; lines: Line[] };

/** The same name in several apps is said once: "Crash alert (4 apps)". */
function names(rows: EmailRow[]): string[] {
  const n = new Map<string, number>();
  for (const r of rows) n.set(r.name, (n.get(r.name) ?? 0) + 1);
  return [...n].map(([name, k]) => (k > 1 ? `${name} (${k} apps)` : name));
}

/** Which inbox gets which emails, most first. An email with two addresses is under both. */
export function byInbox(rows: EmailRow[]): { inboxes: Inbox[]; off: string[]; own: number } {
  const addresses = [...new Set(rows.flatMap((r) => r.to))];
  const inboxes = addresses.map((address) => {
    const mine = rows.filter((r) => r.to.includes(address));
    const lines = CATEGORIES.flatMap(([category, title]) => {
      const list = mine.filter((r) => r.category === category);
      if (!list.length) return [];
      // A service that says both why and where is one the founder can still move.
      const note = list.find((r) => category === "services" && r.fixed && r.url)?.fixed;
      return [{ category, title, names: names(list), ...(note ? { note } : {}) }];
    });
    return { address, count: mine.length, lines };
  });
  return {
    inboxes: inboxes.sort((a, b) => b.count - a.count || a.address.localeCompare(b.address)),
    off: names(rows.filter((r) => !r.to.length && !r.fixed && !r.url)),
    own: rows.filter((r) => !r.to.length && r.fixed).length,
  };
}
