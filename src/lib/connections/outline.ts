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

export type Outline = { sheets: { name: string; hyperlinks: number; rows: string[][] }[] };
export const outlineShape: z.ZodType<Outline> = z.object({
  sheets: z.array(z.object({ name: z.string(), hyperlinks: z.number(), rows: z.array(z.array(z.string())) })),
});

const SECRET = /pas+w|pas+\s?(code|phrase)|\bpass\b|pwd|psw|\bpw\b|secret|token|key|\bpin\b|otp|\bcodes?\b|cred|\bauth\b|private|recover|backup|2fa|mfa|salt|hash|signing|cvv|card|dsn|conn(ection)?[\s_]?str|webhook|answer|phrase|\bvalues?\b/i;
/** "API_KEY" has no word break around its parts; spaces give it some. */
const isSecretLabel = (s: string) => SECRET.test(s.replace(/[_-]+/g, " "));
/** Headings whose column names things rather than unlocking them. */
const NAMING = /^(app(lication)?s?|products?|projects?|platforms?|services?|tools?|tech(nology)?( stack)?|stack|providers?|vendors?|category|type|environment|env|purpose|used for|usage|plan|tier|status|region|(s|sr|sl)?\.?\s?no\.?|#)( name)?$/i;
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
    const count = text.split(/\s+/).length;
    if (isSecretLabel(text) && !(count <= 5 && allKnown(text) && !/\b(is|was)\b/i.test(text))) return marker("hidden", text);
    if (allKnown(text)) return text;
    if (context === "naming" && text.length <= 80) return text.replace(EMAIL, (m) => marker("email", m)).replace(LINK, shortLink);
    if (count <= 3) return marker("hidden", text);
    // A sentence: known words stay, the rest is hidden word by word.
    return text
      .split(/\s+/)
      .map((w) => (isAll(EMAIL, w) ? marker("email", w) : isAll(LINK, w) ? shortLink(w) : allKnown(w) ? w : "…"))
      .join(" ")
      .replace(/…(?: …)+/g, "…");
  }

  function maskSheet(rows: string[][]): string[][] {
    let headings: string[] | null = null;
    let interrupted = false; // an empty or one-cell row since the headings: the table may have ended
    return rows.map((row) => {
      if (isHeadingRow(row)) {
        headings = row;
        interrupted = false;
        return row.map((c) => (/^[\w\s./&()#'-]*$/.test(c) ? c : marker("hidden", c)));
      }
      const filled = row.filter(Boolean).length;
      if (filled < 2) interrupted = true;
      const inTable = !interrupted || filled > 2;
      let rowSecret = false; // the nearest label to the left names a credential
      return row.map((cell, i) => {
        if (!cell) return "";
        const left = row[i - 1] ?? "";
        const heading = headings?.[i];
        if (isLabel(left)) rowSecret = isSecretLabel(left);
        const afterSecretLabel = isLabel(left) && isSecretLabel(left);
        const headingSecret = !!heading && isSecretLabel(heading);
        if (isLabel(cell) && !afterSecretLabel && !headingSecret) return cell;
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

  return { sheets: sheets.map((s) => ({ name: maskLine(s.name, "naming"), hyperlinks: s.hyperlinks, rows: maskSheet(s.rows) })) };
}
