import { z } from "zod";
import type { Sheet } from "./sheet";

/**
 * What a sheet looks like without what it says: sheet names, headings, counts, and the values of
 * only those columns the admin chose to leave readable. Everything else is hidden by default, and
 * anything that looks like a password or key stays hidden even in a readable column.
 */

export type Column = { letter: string; heading: string; filled: number; kinds: string[]; multiline: boolean; open: boolean };
export type SheetOutline = { name: string; rowCount: number; hyperlinks: number; headingRow: boolean; columns: Column[]; sample: string[][] };
export type Outline = { sheets: SheetOutline[] };

/** Chosen readable columns, as "sheet index:column index". */
export type OpenColumns = ReadonlySet<string>;
export const columnKey = (sheet: number, column: number) => `${sheet}:${column}`;

export const HIDDEN = "••••";
const MAX_SAMPLE_ROWS = 300;
const MAX_TEXT = 160;

const SAFE = /^(#|no\.?|s\.?\s?no\.?|sr\.?\s?no\.?|app(lication)?s?|app(lication)? name|product|project|platforms?|platform name|service|tool|tech(nology)?( stack)?|stack|provider|vendor|category|type|environment|env|purpose|used for|usage|plan|tier|status|url|link|website|console|dashboard|login url|login link|go to link|site)$/i;
const HEADING = /\b(app|application|product|project|platform|service|tool|tech|stack|provider|vendor|category|type|environment|env|purpose|url|link|website|user ?name|user|login|email|account|password|pwd|pass|secret|key|token|value|notes?|remarks?|comments?|description|status|name)\b/i;

const letterOf = (i: number): string => (i >= 26 ? letterOf(Math.floor(i / 26) - 1) : "") + String.fromCharCode(65 + (i % 26));

/** Deliberately broad: a harmless value hidden by mistake costs nothing. */
export function looksSecret(value: string): boolean {
  const v = value.trim();
  if (/-----BEGIN|(password|passwd|pwd|secret|token|api.?key)\s*[:=]/i.test(v)) return true;
  if (/^[a-z][a-z0-9+.-]*:\/\/[^/\s]*:[^/\s]*@/i.test(v)) return true;
  return v.split(/\s+/).some((word) => {
    if (/^https?:\/\//i.test(word)) return false; // `safeText` has already shortened links
    if (/^(sk|pk|rk|ghp|gho|github_pat|sb|sbp|xox[a-z]|AKIA|AIza|eyJ|re|whsec|wjcs)[_-]?[A-Za-z0-9_-]{12,}/.test(word)) return true;
    const digit = /\d/.test(word);
    const mixed = /[a-z]/.test(word) && /[A-Z]/.test(word);
    if (word.length >= 8 && digit && mixed) return true;
    if (word.length >= 6 && digit && /[A-Za-z]/.test(word) && /[!@#$%^&*?~+=]/.test(word) && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(word)) return true;
    return word.length >= 24 && digit && /^[A-Za-z0-9_+/=.-]+$/.test(word);
  });
}

/** Text that may be shown: secrets hidden, and links cut down to their address and path. */
function safeText(value: string): string {
  const text = value.replace(/https?:\/\/[^\s]+/gi, (link) => {
    try {
      const u = new URL(link);
      const path = u.pathname.split("/").map((p) => (looksSecret(p) || p.length > 40 ? HIDDEN : p)).join("/");
      return `${u.origin}${path}${u.search || u.hash ? `?${HIDDEN}` : ""}`;
    } catch {
      return HIDDEN;
    }
  });
  if (looksSecret(text)) return HIDDEN;
  return text.length > MAX_TEXT ? `${text.slice(0, MAX_TEXT)}…` : text;
}

function kindOf(v: string): string {
  if (/^https?:\/\/|^www\./i.test(v)) return "link";
  if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(v)) return "email";
  if (/^-?\d+([.,]\d+)?$/.test(v)) return "number";
  return "text";
}

/** Rows above the headings (a title, say) are left out. No recognised heading → -1, so a first row of values is never shown as headings. */
export function headingRowOf(rows: string[][]): number {
  return rows.slice(0, 15).findIndex((r) => {
    const cells = r.filter(Boolean);
    return cells.length >= 2 && cells.filter((c) => c.length <= 40 && HEADING.test(c)).length >= Math.min(2, cells.length);
  });
}

/** Columns readable unless the admin says otherwise: only headings that can't hold a credential. */
export function suggestedOpen(sheets: Sheet[]): Set<string> {
  const open = new Set<string>();
  sheets.forEach((s, si) => {
    const h = headingRowOf(s.rows);
    if (h >= 0) s.rows[h].forEach((c, ci) => { if (SAFE.test(c.trim())) open.add(columnKey(si, ci)); });
  });
  return open;
}

export function outlineOf(sheets: Sheet[], open: OpenColumns): Outline {
  return {
    sheets: sheets.map((s, si) => {
      const h = headingRowOf(s.rows);
      const body = s.rows.slice(h + 1);
      const width = Math.max(0, ...s.rows.map((r) => r.length));
      const columns = Array.from({ length: width }, (_, ci): Column => {
        const values = body.map((r) => r[ci] ?? "").filter(Boolean);
        return {
          letter: letterOf(ci),
          heading: h >= 0 ? safeText(s.rows[h][ci] ?? "") : "",
          filled: values.length,
          kinds: [...new Set(values.map(kindOf))].sort(),
          multiline: values.some((v) => v.includes("\n")),
          open: open.has(columnKey(si, ci)),
        };
      });
      const sample = body.slice(0, MAX_SAMPLE_ROWS).map((r) => columns.map((c, ci) => (!r[ci] ? "" : c.open ? safeText(r[ci]) : HIDDEN)));
      return { name: safeText(s.name), rowCount: body.length, hyperlinks: s.hyperlinks, headingRow: h >= 0, columns, sample };
    }),
  };
}

export const outlineShape = z.object({
  sheets: z.array(
    z.object({
      name: z.string(),
      rowCount: z.number(),
      hyperlinks: z.number(),
      headingRow: z.boolean(),
      columns: z.array(z.object({ letter: z.string(), heading: z.string(), filled: z.number(), kinds: z.array(z.string()), multiline: z.boolean(), open: z.boolean() })),
      sample: z.array(z.array(z.string())),
    }),
  ),
});
