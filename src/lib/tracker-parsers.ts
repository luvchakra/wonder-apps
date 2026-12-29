import type { ProgressRow } from "@/content/progress";

/**
 * Deterministic markdown-table parsers for each product's own live tracker.
 * No LLM involved — a table is found by its exact header cells (robust to
 * the doc growing elsewhere) and parsed with plain string splitting. If a
 * table or field isn't found, the parser throws and the caller keeps
 * whatever data it already had rather than showing wrong numbers.
 */

export type ParsedTracker = {
  rows: ProgressRow[];
  lastUpdated: string | null;
  currentFocus: string | null;
};

function splitRow(line: string): string[] {
  const inner = line.trim().replace(/^\|/, "").replace(/\|$/, "");
  return inner.split("|").map((c) => c.trim());
}

function stripLink(s: string): { text: string; href: string | null } {
  const m = s.match(/^\[([^\]]+)\]\(([^)]+)\)$/);
  return m ? { text: m[1], href: m[2] } : { text: s, href: null };
}

/** Locates a table by its header cells (order-sensitive, whitespace-insensitive) and returns its data rows. */
function findTable(md: string, headerCells: string[]): string[][] | null {
  const lines = md.split("\n");
  const norm = (s: string) => s.replace(/\s+/g, "");
  const needle = norm("|" + headerCells.join("|") + "|");
  let start = -1;
  for (let i = 0; i < lines.length; i++) {
    if (norm(lines[i]).startsWith(needle)) {
      start = i;
      break;
    }
  }
  if (start === -1 || !/^\|?\s*:?-{2,}/.test(lines[start + 1] ?? "")) return null;
  const rows: string[][] = [];
  for (let i = start + 2; i < lines.length; i++) {
    if (!lines[i].trim().startsWith("|")) break;
    rows.push(splitRow(lines[i]));
  }
  return rows;
}

function need<T>(v: T | null | undefined, what: string): T {
  if (v === null || v === undefined) throw new Error(`tracker parse: ${what} not found`);
  return v;
}

/**
 * Reads WonderHome's generated docs/PROGRESS.md "By module" table. Its hand-kept
 * tracking/PROGRESS.md module table drifts from the backlogs, and the repo itself
 * says the generated file is the one to trust. "Left" reads like
 * "3 in progress, 2 not started" or "1 deferred"; deferred counts as set aside,
 * everything else still open counts as remaining.
 */
export function parseWonderHome(md: string): ParsedTracker {
  const table = need(findTable(md, ["Module", "Progress", "Done", "Total", "Left"]), "wonderhome by-module table");
  if (table.length === 0) throw new Error("wonderhome: by-module table matched but had no rows");
  const rows: ProgressRow[] = table.map((c) => {
    const [moduleCell, , done, total, left] = c;
    const m = moduleCell.match(/^(\d+)\s+(.+)$/);
    if (!m) throw new Error(`wonderhome: unexpected module cell "${moduleCell}"`);
    const [, id, name] = m;
    const t = Number(total);
    const d = Number(done);
    if (!Number.isFinite(t) || !Number.isFinite(d)) throw new Error(`wonderhome: non-numeric row for ${id}`);
    const setAside = Number(left.match(/(\d+)\s+deferred/)?.[1] ?? 0);
    const remaining = t - d - setAside;
    if (remaining < 0) throw new Error(`wonderhome: counts don't add up for ${id}`);
    const note = setAside > 0 ? `${setAside} deferred` : undefined;
    return { id, name, total: t, done: d, partial: 0, notStarted: remaining, setAside, status: remaining === 0 ? "Done" : "In Progress", note };
  });
  const lastUpdated = md.match(/_Generated\s+([\d-]+)\s+from/)?.[1] ?? null;
  return { rows, lastUpdated, currentFocus: null };
}

export function parseWonderWorks(md: string): ParsedTracker {
  const table = need(findTable(md, ["Epic", "Done", "Partial", "Backlog", "Status"]), "wonderworks at-a-glance table");
  if (table.length === 0) throw new Error("wonderworks: at-a-glance table matched but had no rows");
  const rows: ProgressRow[] = table.map((c) => {
    const [epic, done, partial, backlog, statusRaw] = c;
    const idMatch = epic.match(/^(\d+)\.\s*(.+)$/);
    const id = idMatch ? idMatch[1] : epic;
    const name = idMatch ? idMatch[2] : epic;
    let status = "In Progress";
    if (statusRaw.startsWith("✅")) status = "Done";
    else if (statusRaw.startsWith("⬜")) status = "Backlog";
    else if (statusRaw.startsWith("⛔")) status = "Blocked";
    const note = statusRaw.replace(/^[✅🟡⬜⛔]\s*/u, "").trim();
    const d = Number(done);
    const p = Number(partial);
    const b = Number(backlog);
    if (![d, p, b].every(Number.isFinite)) throw new Error(`wonderworks: non-numeric row for ${epic}`);
    return { id, name, total: d + p + b, done: d, partial: p, notStarted: b, setAside: 0, status, note: note || undefined };
  });
  const lu = md.match(/^_Last updated:\s*([\d-]+)\s*—\s*(.+?)_\s*$/m);
  return { rows, lastUpdated: lu?.[1] ?? null, currentFocus: lu?.[2]?.replace(/^"|"$/g, "") ?? null };
}

export function parseWonderArk(md: string): ParsedTracker {
  const table = need(findTable(md, ["Backlog", "Done", "Set aside", "Remaining", "Total"]), "wonderark backlog table");
  if (table.length === 0) throw new Error("wonderark: backlog table matched but had no rows");
  const rows: ProgressRow[] = table.map((c, i) => {
    const [backlogLinked, done, setAside, , total] = c;
    const { text: name, href } = stripLink(backlogLinked);
    const idMatch = href?.match(/(\d+)-[A-Za-z-]+\.md/);
    const id = idMatch ? idMatch[1] : String(i + 1);
    const d = Number(done);
    const sa = Number(setAside);
    const t = Number(total);
    if (![d, sa, t].every(Number.isFinite)) throw new Error(`wonderark: non-numeric row for ${name}`);
    const remaining = t - d - sa;
    return {
      id,
      name,
      total: t,
      done: d,
      partial: 0,
      notStarted: remaining,
      setAside: sa,
      status: sa === t ? "Superseded" : remaining === 0 ? "Done" : "In Progress",
    };
  });
  return { rows, lastUpdated: null, currentFocus: null };
}

export function parseWonderID(md: string): ParsedTracker {
  const table = need(findTable(md, ["#", "Agent", "Done", "Partial", "Deferred", "Not Started", "Total", "Progress"]), "wonderid by-module table");
  if (table.length === 0) throw new Error("wonderid: by-module table matched but had no rows");
  const rows: ProgressRow[] = table.map((c) => {
    const [id, nameLinked, done, partial, deferred, notStarted, total] = c;
    const { text: nameRaw } = stripLink(nameLinked);
    const d = Number(done);
    const p = Number(partial);
    const def = Number(deferred);
    const ns = Number(notStarted);
    const t = Number(total);
    if (![d, p, def, ns, t].every(Number.isFinite)) throw new Error(`wonderid: non-numeric row for ${nameRaw}`);
    return { id, name: nameRaw.replace(/\s*Agent$/, ""), total: t, done: d, partial: p, notStarted: ns, setAside: def, status: ns + p === 0 && def === 0 ? "Done" : "In Progress" };
  });
  const gen = md.match(/^Generated\s+([\d-]+)\s+from/m);
  return { rows, lastUpdated: gen?.[1] ?? null, currentFocus: null };
}

/**
 * Wonder Creator keeps one running log: every dated deliverable is a table row
 * under a heading, with a Status cell. Each section becomes one row here and
 * every status row inside it is counted; a status this parser doesn't recognise
 * throws, so a changed vocabulary never turns into wrong numbers.
 */
export function classifyCreatorStatus(raw: string): "done" | "partial" | "notStarted" {
  const s = raw.replace(/\*+/g, "").trim().toLowerCase();
  if (/partial|partly|in progress|in-progress/.test(s)) return "partial";
  if (/^done/.test(s) || /^phases .+ done$/.test(s)) return "done";
  if (/^not started|^backlog|^todo|^planned/.test(s)) return "notStarted";
  throw new Error(`wondercreator: unrecognised status "${raw}"`);
}

/** "Last updated: 24 December 2026" (or an ISO date) as YYYY-MM-DD; null when the file has no such line. */
export function statedDate(md: string): string | null {
  const raw = md.match(/^\W*Last updated:?\W*(\d{4}-\d{2}-\d{2}|\d{1,2} [A-Z][a-z]+ \d{4})/m)?.[1];
  if (!raw) return null;
  if (raw.includes("-")) return raw;
  const t = Date.parse(`${raw} UTC`);
  return Number.isNaN(t) ? null : new Date(t).toISOString().slice(0, 10);
}

export function parseWonderCreator(md: string): ParsedTracker {
  const lines = md.split("\n");
  const sections: { name: string; counts: { done: number; partial: number; notStarted: number } }[] = [];
  let heading = "";
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i];
    const h = l.match(/^#{1,3}\s+(.+?)\s*$/);
    if (h) heading = h[1];
    if (!l.startsWith("|") || !/^\|?\s*:?-{2,}/.test(lines[i + 1] ?? "")) continue;
    const header = splitRow(l);
    const statusAt = header.indexOf("Status");
    let j = i + 2;
    const rows: string[][] = [];
    for (; j < lines.length && lines[j].trim().startsWith("|"); j++) rows.push(splitRow(lines[j]));
    i = j - 1;
    if (statusAt === -1) continue;
    const name = heading.replace(/\s*\([^)]*\)\s*$/, "").trim() || "Untitled";
    let sec = sections.find((s) => s.name === name);
    if (!sec) sections.push((sec = { name, counts: { done: 0, partial: 0, notStarted: 0 } }));
    for (const r of rows) {
      if (r.length <= statusAt) continue;
      sec.counts[classifyCreatorStatus(r[statusAt])]++;
    }
  }
  if (sections.length === 0) throw new Error("tracker parse: wondercreator status tables not found");
  const rows: ProgressRow[] = sections.map((s, i) => {
    const total = s.counts.done + s.counts.partial + s.counts.notStarted;
    return {
      id: String(i + 1).padStart(2, "0"),
      name: s.name,
      total,
      done: s.counts.done,
      partial: s.counts.partial,
      notStarted: s.counts.notStarted,
      setAside: 0,
      status: s.counts.done === total ? "Done" : "In Progress",
    };
  });
  return { rows, lastUpdated: statedDate(md), currentFocus: null };
}

export const TRACKER_SOURCES: Record<string, { raw: string; parse: (md: string) => ParsedTracker }> = {
  wonderhome: { raw: "https://raw.githubusercontent.com/luvchakra/wonder-home/main/docs/PROGRESS.md", parse: parseWonderHome },
  wonderworks: { raw: "https://raw.githubusercontent.com/luvchakra/wonder-works/main/docs/PROGRESS.md", parse: parseWonderWorks },
  wonderark: { raw: "https://raw.githubusercontent.com/luvchakra/founder-collab/main/docs/PROGRESS-TRACKER.md", parse: parseWonderArk },
  wonderid: { raw: "https://raw.githubusercontent.com/luvchakra/wonder-agent/main/docs/PROGRESS.md", parse: parseWonderID },
  wondercreator: { raw: "https://raw.githubusercontent.com/luvchakra/wonder-creator/main/docs/progress.md", parse: parseWonderCreator },
};
