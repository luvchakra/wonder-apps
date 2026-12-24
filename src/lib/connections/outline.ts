import { z } from "zod";
import type { Sheet } from "./sheet";
import { allKnown, hasFieldWord } from "./vocabulary";

/**
 * A copy of an uploaded sheet with everything that could be a credential replaced, so its
 * structure can be analysed without the values. Nobody prepares the sheet or marks columns: every
 * cell is judged by what it says and by the headings and labels around it, and a cell that can't
 * be told apart safely is hidden. The same value always gets the same marker ("[hidden 4]",
 * "[email 1]"), so an account used in many places is still recognisable. Rows and columns keep
 * the positions `readSheets` gives them, so an analysis can point back at the encrypted original.
 */

/** Raise it when the rules below change: stored sheets with an older copy are then masked again. */
export const OUTLINE_VERSION = 2;

export type Outline = { v?: number; sheets: { name: string; hyperlinks: number; rows: string[][] }[] };
export const outlineShape: z.ZodType<Outline> = z.object({
  v: z.number().optional(),
  sheets: z.array(z.object({ name: z.string(), hyperlinks: z.number(), rows: z.array(z.array(z.string())) })),
});

const SECRET = /pas+w|pas+\s?(code|phrase)|\bpass\b|pwd|psw|\bpw\b|secret|token|key|\bpin\b|otp|\bcodes?\b|cred|\bauth\b|private|recover|backup|2fa|mfa|salt|hash|signing|cvv|card|dsn|conn(ection)?[\s_]?str|webhook|answer|phrase|\bvalues?\b/i;
/** "API_KEY" has no word break around its parts; spaces give it some. */
const isSecretLabel = (s: string) => SECRET.test(s.replace(/[_-]+/g, " "));
/** Headings whose column names things rather than unlocking them. */
const NAMING = /^(app(lication)?s?|products?|projects?|platforms?|services?|tools?|tech(nology)?( stack)?|stack|providers?|vendors?|category|type|environment|env|purpose|used for|usage|plan|tier|status|region|(s|sr|sl)?\.?\s?no\.?|#)( name)?$/i;
/** In a "Key | Value | Notes" table the key column holds names, and each name says what its row's value is. */
const NAME_COLUMN = /^(keys?|names?|variables?|settings?|fields?)$/i;
const VALUE_COLUMN = /^values?$/i;
const NOTES_COLUMN = /^(notes?|remarks?|comments?|description)$/i;
/** SUPABASE_SERVICE_ROLE_KEY: a setting's name, not its value. */
const isSettingName = (s: string) => /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(s) && s.split("_").some(allKnown) && s.split("_").every((p) => p.length <= 16 && (!/\d/.test(p) || p.length <= 4));
const EMAIL = /[^\s@<>()[\],;:"']+@[^\s@<>()[\],;:"']+\.[a-z]{2,}/gi;
const LINK = /https?:\/\/[^\s<>"']+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|app|dev|ai|co|in|biz|me|cloud|sh|so|xyz)\b(?:\/[^\s<>"']*)?/gi;
const isAll = (re: RegExp, s: string) => s.replace(re, "").trim() === "";

/** Deliberately broad: a harmless value hidden by mistake costs little. */
export function looksSecret(value: string): boolean {
  if (/-----BEGIN|:\/\/[^/\s]*:[^/\s]*@/.test(value)) return true;
  return value.split(/\s+/).some((word) => {
    const digit = /\d/.test(word);
    if (/^(sk|pk|rk|ghp|gho|github_pat|sb|sbp|xox[a-z]|AKIA|AIza|eyJ|re|whsec|wjcs)[_-]?[A-Za-z0-9_-]{12,}/.test(word)) return true;
    if (word.length >= 6 && digit && /[A-Za-z]/.test(word)) return true;
    if (word.length >= 5 && /[A-Za-z0-9]/.test(word) && /[!@#$%^*~=]/.test(word)) return true;
    return word.length >= 24 || /^\d{3,}$/.test(word);
  });
}

/** Where a link goes, without anything that could open it: no sign-in part, query or odd-looking path. */
function shortLink(raw: string): string {
  try {
    const u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    const path = u.pathname.split("/").map((p) => (/^[a-z._-]{0,30}$/i.test(p) || /^\d{1,2}$/.test(p) ? p : "…")).join("/");
    return `${u.origin}${path === "/" ? "" : path}${u.search || u.hash ? "?…" : ""}`;
  } catch {
    return "[link]";
  }
}

const isLabel = (s: string) => s.length <= 60 && !/\n|\b(is|was)\b/i.test(s) && s.split(/\s+/).length <= 6 && allKnown(s) && hasFieldWord(s);

/** A heading row: at least two labels, mostly labels, and no value-like cell. */
function isHeadingRow(row: string[]): boolean {
  const cells = row.filter(Boolean);
  const labels = cells.filter(isLabel).length;
  return labels >= 2 && labels >= cells.length * 0.6 && cells.every((c) => c.length <= 60 && !looksSecret(c) && c.search(EMAIL) < 0 && c.search(LINK) < 0);
}

type Context = "secret" | "naming" | "plain" | "unknown";

export function outlineOf(sheets: Sheet[]): Outline {
  const seen = new Map<string, string>();
  let hidden = 0;
  let emails = 0;
  const marker = (kind: "hidden" | "email", value: string) => {
    const key = value.trim().toLowerCase() === value.trim() || kind === "email" ? `${kind}:${value.trim().toLowerCase()}` : `${kind}=${value.trim()}`;
    if (!seen.has(key)) seen.set(key, `[${kind} ${kind === "email" ? ++emails : ++hidden}]`);
    return seen.get(key)!;
  };

  function maskLine(line: string, context: Context): string {
    const text = line.trim();
    if (!text) return "";
    if (context === "secret") return marker("hidden", text);
    // "Password: …", "User = …", "Key - …" inside one cell
    const pair = /^([^:=]{2,40}?)\s*(?::(?!\/\/)|=|\s[-–]\s)\s*(.+)$/.exec(text);
    if (pair && allKnown(pair[1])) return `${pair[1]}: ${maskLine(pair[2], isSecretLabel(pair[1]) ? "secret" : context === "naming" ? "plain" : context)}`;
    if (/-----BEGIN|:\/\/[^/\s]*:[^/\s]*@/.test(text)) return marker("hidden", text);
    if (isAll(EMAIL, text)) return text.replace(EMAIL, (m) => marker("email", m));
    if (isAll(LINK, text)) return text.replace(LINK, shortLink);
    if (context === "unknown" || looksSecret(text.replace(EMAIL, "").replace(LINK, ""))) return marker("hidden", text);
    if (allKnown(text) && !(isSecretLabel(text) && (text.split(/\s+/).length > 5 || /\b(is|was)\b/i.test(text)))) return text;
    if (context === "naming" && text.length <= 80 && !isSecretLabel(text)) return text.replace(EMAIL, (m) => marker("email", m)).replace(LINK, shortLink);
    if (text.split(/\s+/).length <= 3) return marker("hidden", text);
    return knownWords(text);
  }

  /** Known words stay, the rest is hidden word by word, and so is whatever a word like "password" introduces. */
  function knownWords(text: string): string {
    const mentions = isSecretLabel(text);
    let telling = false; // past "… is", ":" or "=" in a sentence about a credential
    let after = false; // right after such a word
    return text
      .split(/\s+/)
      .map((w) => {
        if (isAll(EMAIL, w)) return marker("email", w);
        if (isAll(LINK, w)) return shortLink(w);
        const bare = w.replace(/^\W+|\W+$/g, "");
        const show = !telling && (!after || /^(for|in|of|to|from|and|or|the|on|as|with|is|was)$/i.test(bare)) && (allKnown(w) || isSettingName(bare));
        after = isSecretLabel(w);
        if (mentions && (/^(is|was)$/i.test(bare) || /[:=]$/.test(w) || /^[-–]$/.test(w))) telling = true;
        return show ? w : "…";
      })
      .join(" ")
      .replace(/…(?: …)+/g, "…");
  }

  /** A cell in a name position: a setting's name whole, otherwise its known words, or a marker when it has none. */
  function maskName(text: string): string {
    if (isSettingName(text)) return text;
    if (/[:=]\s*\S/.test(text) || isAll(EMAIL, text) || isAll(LINK, text)) return maskLine(text, "plain");
    const shown = knownWords(text);
    return /[a-z]/i.test(shown) ? shown : marker("hidden", text);
  }

  function maskSheet(rows: string[][]): string[][] {
    let headings: string[] | null = null;
    let interrupted = false; // an empty or one-cell row since the headings: the table may have ended
    return rows.map((row) => {
      if (isHeadingRow(row)) {
        headings = row;
        interrupted = false;
        return row.map((c) => (/^[\w\s./&()#'-]*$/.test(c) ? c : maskName(c)));
      }
      const filled = row.filter(Boolean).length;
      if (filled < 2) interrupted = true;
      const inTable = !interrupted || filled > 2;
      const nameAt = headings?.some((h) => VALUE_COLUMN.test(h)) ? headings.findIndex((h) => NAME_COLUMN.test(h)) : -1;
      const name = nameAt >= 0 ? (row[nameAt] ?? "") : "";
      const plainValue = (allKnown(name) || isSettingName(name)) && !isSecretLabel(name);
      let rowSecret = false; // the nearest label to the left names a credential
      return row.map((cell, i) => {
        if (!cell) return "";
        const left = row[i - 1] ?? "";
        if (nameAt >= 0 && i < headings!.length) {
          if (i === nameAt) return cell.split(/\r?\n/).map(maskName).join("\n");
          const kind = NOTES_COLUMN.test(headings![i]) || plainValue ? "plain" : "secret";
          return cell.split(/\r?\n/).map((l) => maskLine(l, kind)).join("\n");
        }
        const heading = headings?.[i];
        if (isLabel(left)) rowSecret = isSecretLabel(left);
        const afterSecretLabel = isLabel(left) && isSecretLabel(left);
        const headingSecret = !!heading && isSecretLabel(heading);
        if (isLabel(cell) && !afterSecretLabel && !headingSecret) return cell;
        // The first cell of a row that goes on with a label ("Payroll | Login | …") is a section's name.
        if (i === 0 && isLabel(row[1] ?? "") && /^[A-Za-z][A-Za-z &-]{0,39}$/.test(cell)) return cell;
        if (i === 0 && !headingSecret && !cell.includes("\n")) return maskName(cell);
        const context: Context =
          rowSecret || headingSecret ? "secret"
          : heading ? (inTable && NAMING.test(heading.trim()) ? "naming" : "plain")
          : headings && i > 0 ? "unknown" // a column without a heading, in a sheet that has them
          : !headings && left && left.search(EMAIL) >= 0 ? "secret" // no headings: what follows a login is most likely its password
          : "plain";
        return cell
          .split(/\r?\n/)
          .map((l, n, all) => maskLine(l, n && isAll(EMAIL, all[n - 1].trim()) && all[n - 1].trim() && !/[:=]/.test(l) ? "secret" : context))
          .join("\n");
      });
    });
  }

  return { v: OUTLINE_VERSION, sheets: sheets.map((s) => ({ name: maskLine(s.name, "naming"), hyperlinks: s.hyperlinks, rows: maskSheet(s.rows) })) };
}
