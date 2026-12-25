import { z } from "zod";
import type { Sheet } from "./sheet";
import { tailOf } from "./schema";
import { allKnown, hasFieldWord } from "./vocabulary";

/**
 * A copy of an uploaded sheet with its passwords, keys and tokens replaced, so its structure can
 * be analysed without them. Nobody prepares the sheet or marks columns: every cell is judged by
 * the label or heading it belongs to and by what it looks like. IDs, usernames, links and notes
 * stay readable. A hidden value becomes "[hidden 4 …x7Q]": the same value always gets the same
 * number, and its last characters let the owner recognise it. Rows and columns keep the positions
 * `readSheets` gives them, so an analysis can point back at the encrypted original.
 */

/** Raise it when the rules below change: stored sheets with an older copy are then masked again. */
export const OUTLINE_VERSION = 4;

export type Outline = { v?: number; sheets: { name: string; hyperlinks: number; rows: string[][] }[] };
export const outlineShape: z.ZodType<Outline> = z.object({
  v: z.number().optional(),
  sheets: z.array(z.object({ name: z.string(), hyperlinks: z.number(), rows: z.array(z.array(z.string())) })),
});

type Kind = "secret" | "id" | "plain" | "loose";

/** Labels whose value names something rather than unlocking it, by their last word. */
const NAMES_LAST = /\b(ids?|identifiers?|numbers?|no|names?|usernames?|e?mails?|urls?|uris?|links?|origins?|hosts?|ports?|regions?|domains?|subject|endpoint|repo|repository|date|expiry|limit|plan)$/;
const PUBLIC = /\b(publishable|public|anon|site key)\b/;
const CREDENTIAL = /pas+w(or)?d|\bpass( ?(code|phrase|key))?s?\b|\bpass(code|phrase|key)s?\b|\bp(s)?wd?\b|\bpsw\b|secret|token|\bkeys?\b|\bpin\b|\botp\b|\bcodes?\b|\bcred(ential)?s?\b|\bprivate\b|\brecovery\b|\b(2fa|mfa)\b|\bsalt\b|\bhash\b|\bcvv\b|\bcard\b|\bdsn\b|\bservice role\b|\bphrase\b|\banswer\b|\bwebhook\b|^values?$/;
/** Database addresses carry their password inside. */
const DATABASE_ADDRESS = /\b(db|database|postgres\w*|mongo\w*|redis|connection|pooler|direct)\b.*\b(url|uri|string|str)\b|\bconn(ection)? ?str/;
const NAMES_SOMEWHERE = /\b(login|account|user|username|e?mail|admin|browser|owner|project|region|domain|website|status)\b/;

/** What a label says about its value; null when it says nothing. "API_KEY" and "apiKey" read as words. */
export function labelKind(label: string): "secret" | "id" | null {
  if (label.length > 90 || label.includes("\n")) return null;
  // "RAZORPAY_KEY_ID: …": what follows is the value, not the name.
  const s = label.replace(/[:=]\s*\S.*$/, "").replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\W]+/g, " ").trim().toLowerCase();
  if (!s || s.split(" ").length > 8) return null;
  if (DATABASE_ADDRESS.test(s)) return "secret";
  if (NAMES_LAST.test(s)) return "id";
  if (PUBLIC.test(s) && !/private|secret|service|passw|token/.test(s)) return "id";
  if (CREDENTIAL.test(s)) return "secret";
  return NAMES_SOMEWHERE.test(s) ? "id" : null;
}

/** In a "Key | Value | Notes" table the key column holds names, and each name says what its row's value is. */
const NAME_COLUMN = /^(keys?|names?|variables?|settings?|fields?)$/i;
const VALUE_COLUMN = /^values?$/i;
const NOTES_COLUMN = /^(notes?|remarks?|comments?|description)$/i;
/** SUPABASE_SERVICE_ROLE_KEY: a setting's name, not its value. */
const isSettingName = (s: string) => /^[A-Z][A-Z0-9]*(_[A-Z0-9]+)+$/.test(s) && s.split("_").every((p) => p.length <= 16 && (!/\d/.test(p) || p.length <= 4));
const EMAIL = /[^\s@<>()[\],;:"']+@[^\s@<>()[\],;:"']+\.[a-z]{2,}/gi;
const LINK = /https?:\/\/[^\s<>"']+|\b(?:[a-z0-9-]+\.)+(?:com|net|org|io|app|dev|ai|co|in|biz|me|cloud|sh|so|xyz)\b(?:\/[^\s<>"']*)?/gi;
const isAll = (re: RegExp, s: string) => s.replace(re, "").trim() === "";

/** Contains a password or key whatever its label says. */
const UNMISTAKABLE = /-----BEGIN|:\/\/[^/\s]*:[^/\s]*@/;
const isKeyShaped = (w: string) => /^(sk|rk|re|whsec|wjcs|sbp|sb_secret|gh[pousr]|github_pat|glpat|xox[a-z]|fm\d|npm|vcp)[_-]\S{12,}|^(AIza|GOCSPX|FlyV1)\S{12,}|^eyJ\S{20,}/.test(w) && !isAnonJwt(w);
/** A public key in the older format says so inside. */
function isAnonJwt(w: string): boolean {
  try {
    return (JSON.parse(Buffer.from(w.split(".")[1], "base64url").toString("utf8")) as { role?: string }).role === "anon";
  } catch {
    return false;
  }
}

function isSecretWord(raw: string): boolean {
  const w = raw.replace(/^[("'[]+|[)"'\],;:.]+$/g, "");
  if (isKeyShaped(w)) return true;
  if (/^(sb_publishable|pk|rzp)_/.test(w) || isAnonJwt(w) || isSettingName(w) || allKnown(w)) return false;
  if (w.includes("/") && !/[+=]/.test(w)) return w.split("/").some((p) => p.length < w.length && isSecretWord(p));
  const letters = /[a-z]/i.test(w);
  const digits = (w.match(/\d/g) ?? []).length;
  const symbol = /[!@#$%^&*~=+?]/.test(w);
  const mixed = /[a-z]/.test(w) && /[A-Z]/.test(w);
  if (w.length >= 20) return (letters && digits > 0) || (w.match(/[a-z][A-Z]/g) ?? []).length >= 3;
  if (w.length >= 8) return letters && digits > 0 && (symbol || mixed || digits > 1);
  return w.length >= 5 && letters && digits > 0 && symbol;
}
export const looksSecret = (value: string) =>
  UNMISTAKABLE.test(value) || value.replace(EMAIL, "").replace(LINK, "").split(/\s+/).some(isSecretWord) || (/^([a-z]{4} ){3}[a-z]{4}$/.test(value.trim()) && !allKnown(value));

/** A link as it stands, without anything that could open it: no sign-in part, query or key-like path. */
function shortLink(raw: string): string {
  try {
    const u = new URL(/^https?:/i.test(raw) ? raw : `https://${raw}`);
    const path = u.pathname.split("/").map((p) => (isSecretWord(p) && !/^[a-z]{20}$/.test(p) ? "…" : p)).join("/");
    const kept = `${u.origin}${path === "/" ? "" : path}${u.search || u.hash ? "?…" : ""}`;
    return /^https?:/i.test(raw) ? kept : kept.replace("https://", "");
  } catch {
    return "[link]";
  }
}

const isLabel = (s: string) => s.length <= 60 && !/\n|\b(is|was)\b/i.test(s) && s.split(/\s+/).length <= 6 && allKnown(s) && hasFieldWord(s);

/** A heading row: at least two labels, mostly labels, and no value-like cell. */
function isHeadingRow(row: string[]): boolean {
  const cells = row.filter(Boolean);
  if (cells.some((c) => STATUS.test(c))) return false;
  const labels = cells.filter(isLabel).length;
  return labels >= 2 && labels >= cells.length * 0.6 && cells.every((c) => c.length <= 60 && !looksSecret(c) && c.search(EMAIL) < 0 && c.search(LINK) < 0);
}

/** "#123", "@home1": nothing but a password starts like this and stands alone. */
const SYMBOL_FIRST = /^[#@!$%^&*]\S{2,}$/;
const STATUS = /^(yes|no|none|n\/?a|set|on|off|true|false|enabled|disabled|pending|done|tbd|to ?do|empty|missing|same( as above)?|not (set|needed|used|yet|applicable|available|in your notes)|[-–—.]+)$/i;
/** A sentence rather than a password made of words. */
const isSentence = (s: string) => s.split(/\s+/).length >= 5 && (s.match(/\b(the|is|are|in|on|for|to|and|of|it|this|with|from|as|a)\b/gi) ?? []).length >= 2;

export function outlineOf(sheets: Sheet[]): Outline {
  const seen = new Map<string, number>();
  const hide = (value: string) => {
    const v = value.trim();
    if (!seen.has(v)) seen.set(v, seen.size + 1);
    const tail = tailOf(v);
    return `[hidden ${seen.get(v)}${tail ? ` …${tail}` : ""}]`;
  };

  /** Hidden somewhere in the file, so hidden everywhere; a platform's name ("Vercel") stays. */
  const isHiddenValue = (s: string) => seen.has(s) && !(allKnown(s) && /[A-Z]/.test(s)) && !STATUS.test(s);

  function maskLine(line: string, kind: Kind): string {
    const text = line.trim();
    if (!text) return "";
    if (isHiddenValue(text)) return hide(text);
    if (kind === "secret") {
      if (STATUS.test(text) || isAll(EMAIL, text) || text.split(/[\s,]+/).every((w) => isSettingName(w))) return text;
      if (isAll(LINK, text) && !UNMISTAKABLE.test(text) && shortLink(text) === text.replace(/\/$/, "")) return text;
      return isSentence(text) ? maskWords(text) : hide(text);
    }
    if (UNMISTAKABLE.test(text)) return hide(text);
    // "Password: …", "User = …", "Key - …" inside one cell
    const pair = /^([^:=]{2,60}?)\s*(:(?!\/\/)|=|\s[-–]\s)\s*(\S.*)$/.exec(text);
    const says = pair && pair[1].split(/\s+/).length <= 6 ? labelKind(pair[1]) : null;
    if (pair && says) return `${pair[1]}: ${maskLine(pair[3], says)}`;
    if (isAll(EMAIL, text)) return text;
    if (isAll(LINK, text)) return text.replace(LINK, shortLink);
    // "someone/#rest": a login with its password written behind it
    const both = /^([^\s/]+)(\s*\/\s*)(\S+)$/.exec(text);
    if (both && (SYMBOL_FIRST.test(both[3]) || isSecretWord(both[3]))) return `${both[1]}${both[2]}${hide(both[3])}`;
    if (SYMBOL_FIRST.test(text)) return hide(text);
    if (kind === "id") return text.split(/(\s+)/).map((w) => (isKeyShaped(w) ? hide(w) : w)).join("");
    if (/^([a-z]{4} ){3}[a-z]{4}$/.test(text) && !allKnown(text)) return hide(text);
    if (kind === "loose" && /^\S{6,}$/.test(text) && !allKnown(text) && !isSettingName(text) && !/^[\d+-]+$/.test(text)) return hide(text);
    return maskWords(text);
  }

  /** Free text stays, except words that look like a key and whatever "the password is" introduces. */
  function maskWords(text: string): string {
    let named = false; // the sentence has mentioned a credential
    let telling = false; // and is now giving it
    return text
      .split(/(\s+)/)
      .map((w) => {
        if (!w.trim()) return w;
        const bare = w.replace(/^\W+|\W+$/g, "");
        if (telling && !/^(a|an|the|not|now|set|stored|used|in|on|for|from|same|only|also|already|required|needed|missing|empty|kept|sent|added|shown|created|its?|your|my)$/i.test(bare)) {
          if (/[.;,]$/.test(w)) telling = named = false;
          return /^\W*$/.test(w) ? w : hide(w.replace(/[.;,]$/, ""));
        }
        telling = false;
        if (isAll(EMAIL, w.replace(/[.,;:)]+$/, ""))) return w;
        if (w.search(LINK) >= 0) return w.replace(LINK, shortLink);
        if (isSecretWord(w) || (bare.length >= 6 && isHiddenValue(bare))) return hide(bare);
        if (labelKind(bare) === "secret") named = true;
        if (named && (/^(is|was)$/i.test(bare) || /[:=]$/.test(w))) telling = true;
        else if (/[.;]$/.test(w)) named = false;
        return w;
      })
      .join("");
  }

  function maskSheet(rows: string[][]): string[][] {
    let headings: string[] | null = null;
    return rows.map((row) => {
      if (isHeadingRow(row) && !(headings && row.includes(""))) {
        headings = row;
        return row.map((c) => maskLine(c, "plain"));
      }
      const nameAt = headings?.some((h) => VALUE_COLUMN.test(h)) ? headings.findIndex((h) => NAME_COLUMN.test(h)) : -1;
      const named = nameAt >= 0 ? labelKind(row[nameAt] ?? "") : null;
      let beside: "secret" | "id" | null = null; // what the nearest label to the left says
      return row.map((cell, i) => {
        if (!cell) return "";
        const left = row[i - 1] ?? "";
        const heading = headings?.[i];
        const lines = (kind: Kind) =>
          cell
            .split(/\r?\n/)
            // Below a login in the same cell sits its password, unless the line names itself.
            .map((l, n, all) => maskLine(l, n && all[n - 1].trim() && isAll(EMAIL, all[n - 1].trim()) && !/[:=]/.test(l) ? "secret" : kind))
            .join("\n");
        if (nameAt >= 0 && i < headings!.length) {
          if (i === nameAt) return lines(row.filter(Boolean).length === 1 ? "loose" : "plain");
          return lines(NOTES_COLUMN.test(headings![i]) ? "plain" : (named ?? "plain"));
        }
        const leftSays = left && !left.includes("\n") && left.split(/\s+/).length <= 6 && left.search(EMAIL) < 0 && left.search(LINK) < 0 && !looksSecret(left) ? labelKind(left) : null;
        if (leftSays) beside = leftSays;
        const headingSays = heading ? labelKind(heading) : null;
        if (isLabel(cell) && leftSays !== "secret" && headingSays !== "secret" && !isHiddenValue(cell)) return cell;
        if (headingSays) return lines(headingSays);
        if (i === 0) return lines("plain");
        // A heading that says nothing yields only to a credential label right beside the cell, and a
        // label that names an ID vouches only for the cell next to it.
        const near = heading ? (leftSays === "secret" ? leftSays : null) : beside === "id" ? leftSays : beside;
        if (near) return lines(near);
        if (!headings && left.search(EMAIL) >= 0) return lines("secret"); // no headings: what follows a login is most likely its password
        return lines(headings && !heading ? "loose" : "plain"); // a column without a heading, in a sheet that has them
      });
    });
  }

  for (const s of sheets) maskSheet(s.rows); // finds every hidden value before anything is kept
  return { v: OUTLINE_VERSION, sheets: sheets.map((s) => ({ name: maskLine(s.name, "plain"), hyperlinks: s.hyperlinks, rows: maskSheet(s.rows) })) };
}
