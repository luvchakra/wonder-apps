import { linesOf, type Word } from "./words";

/** Amounts are whole paise, so that sums are exact. */
export type Entry = { date: Date; text: string; ref: string; change: number; balance: number };
export type Statement = { entries: Entry[]; opening: number };

/** Why a statement can't be trusted. The visitor gets the message and no file. */
export class StatementError extends Error {}

type Column = "date" | "text" | "ref" | "debit" | "credit" | "amount" | "type" | "balance";
type Head = { role: Column; x: number; w: number; main?: boolean };

const ROLES: [Column, RegExp][] = [
  ["type", /^(dr\/cr|cr\/dr|dr\.?\/cr\.?|type|debit\/credit)$/i],
  ["date", /^(date|dt\.?)$/i],
  ["balance", /^balance/i],
  ["debit", /^(withdrawals?|debits?|dr\.?|paid-out)$/i],
  ["credit", /^(deposits?|credits?|cr\.?)$/i],
  ["ref", /^(chq|cheque|ref|chq\.?\/ref|instrument|utr)/i],
  ["text", /^(narration|particulars?|descriptions?|remarks?|details)$/i],
  ["amount", /^amount/i],
];
const MONTHS = "jan feb mar apr may jun jul aug sep oct nov dec".split(" ");

/** One token for each run of letters, however the PDF grouped them. */
export function tokens(words: Word[]): Word[] {
  return words.flatMap((word) => {
    const each = word.w / Math.max(1, word.text.length);
    return [...word.text.matchAll(/\S+/g)].map((m) => ({ ...word, text: m[0], x: word.x + m.index * each, w: m[0].length * each }));
  });
}

/** The date at the start of these tokens, and how many of them it took. A date without its year gives year 0. */
export function dateAt(line: string[], from: number): { day: number; month: number; year: number; used: number } | null {
  const joined = (n: number) => line.slice(from, from + n).join(" ").replace(/,/g, "");
  const full = (year: string) => (year.length === 2 ? 2000 + Number(year) : Number(year));
  for (const used of [1, 2, 3]) {
    if (from + used > line.length) break;
    const text = joined(used);
    let m = /^(\d{1,2})[/.-](\d{1,2})[/.-](\d{4}|\d{2})$/.exec(text);
    if (m) return valid(Number(m[1]), Number(m[2]), full(m[3]), used);
    m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(text);
    if (m) return valid(Number(m[3]), Number(m[2]), Number(m[1]), used);
    m = /^(\d{1,2})[ /-]?([a-z]{3})[a-z]*[ /-]?(\d{4}|\d{2})$/i.exec(text);
    if (m && MONTHS.includes(m[2].toLowerCase())) return valid(Number(m[1]), MONTHS.indexOf(m[2].toLowerCase()) + 1, full(m[3]), used);
  }
  const m = /^(\d{1,2})[ -]([a-z]{3})$/i.exec(joined(2));
  if (m && MONTHS.includes(m[2].toLowerCase())) return valid(Number(m[1]), MONTHS.indexOf(m[2].toLowerCase()) + 1, 0, 2);
  return null;
}

function valid(day: number, month: number, year: number, used: number) {
  return month >= 1 && month <= 12 && day >= 1 && day <= 31 && (year === 0 || (year > 1980 && year < 2100)) ? { day, month, year, used } : null;
}

const AMOUNT = /^\(?(-|\+)?(?:₹|rs\.?|inr)?(-)?(\d[\d,]*\.\d{2})\)?(-)?\(?(cr|dr)?\.?\)?$/i;
type Money = { paise: number; mark: "" | "cr" | "dr"; x: number; w: number };

/** The amounts on a line, each with the Cr or Dr that belongs to it. */
function amounts(line: Word[], from: number): Money[] {
  const found: Money[] = [];
  for (const word of line) {
    const m = AMOUNT.exec(word.text);
    const last = found.at(-1);
    if (m && word.x + word.w > from) {
      const paise = Math.round(Number(m[3].replace(/,/g, "")) * 100);
      found.push({ paise: m[1] === "-" || m[2] || m[4] ? -paise : paise, mark: (m[5]?.toLowerCase() ?? "") as Money["mark"], x: word.x, w: word.w });
    } else if (last && !last.mark && /^\(?(cr|dr)\.?\)?$/i.test(word.text) && word.x - last.x - last.w < 25) last.mark = /cr/i.test(word.text) ? "cr" : "dr";
  }
  return found;
}

const MORE = /^(\(?(inr|rs\.?|₹|cr|dr)\.?|\)|amt\.?|amount|nos?\.?|number|date|dt\.?|balance|details|cheque|chq|ref|id|\/)/i;

/** Finds the table's heading, which may run over up to three lines. */
function heading(lines: Word[][], from: number): { heads: Head[]; end: number } | null {
  const lines3 = lines.slice(from, from + 3).filter((line, i, all) => i === 0 || line[0].y - all[i - 1][0].y < 16);
  for (let n = 1; n <= lines3.length; n++) {
    const heads: Head[] = [];
    for (const word of lines3.slice(0, n).flat()) {
      const text = word.text.replace(/\(.*$/, "").replace(/[:*]$/, "");
      const role = ROLES.find(([, pattern]) => pattern.test(text))?.[0];
      if (role) heads.push({ role, x: word.x, w: word.w });
    }
    const has = (role: Column) => heads.some((h) => h.role === role);
    if (!has("date") || !has("balance") || !(has("debit") || has("credit") || has("amount"))) continue;
    // "Withdrawal Amount" is one column, not a debit column and an amount column.
    const sided = has("debit") && has("credit");
    // Take in the rest of the heading, when it goes on in the next line.
    let end = from + n;
    while (end < from + lines3.length && lines[end].every((w) => MORE.test(w.text))) end++;
    const all = lines3.slice(0, n).flat();
    const kept = heads.filter((h) => !(sided && (h.role === "amount" || h.role === "type")));
    for (const h of kept) if (h.role === "date") h.main = all.some((w) => /^(txn|tran|transaction|post)/i.test(w.text) && Math.abs(w.x + w.w / 2 - h.x - h.w / 2) < 45);
    return { heads: kept, end };
  }
  return null;
}

const distance = (a: { x: number; w: number }, b: { x: number; w: number }) =>
  Math.min(Math.abs(a.x - b.x), Math.abs(a.x + a.w - b.x - b.w), Math.abs(a.x + a.w / 2 - b.x - b.w / 2));
const nearest = (heads: Head[], word: { x: number; w: number }) => heads.reduce((best, h) => (distance(h, word) < distance(best, word) ? h : best));

const OPENING = /\b(opening\s+balance|brought\s+forward|b\/f)\b/i;
const CLOSING = /\b(closing\s+balance|carried\s+forward|c\/f|(grand\s+|sub\s*)?total|statement\s+summary)\b/i;
const FOOT = /^(page\b|\*|this is a|statement\s|generated|registered office|note\b|legend|end of statement|computer generated)/i;

type Raw = { date: { day: number; month: number; year: number }; text: string[]; ref: string[]; money: Money[]; y: number; page: number; type: string };

/** Reads the transactions of a statement and checks every balance. Throws a StatementError unless all of them add up. */
export function readStatement(pages: Word[][]): Statement {
  if (pages.every((words) => words.length < 5))
    throw new StatementError("This PDF is a scan or a photo, so there is no text to read. Download the statement as a PDF from your bank’s website or app.");

  let heads: Head[] = [];
  let opening: number | null = null;
  const rows: Raw[] = [];

  pages.forEach((words, page) => {
    const lines = linesOf(tokens(words));
    const loose: { line: Word[]; y: number }[] = [];
    let inTable = heads.length > 0;
    let above = false;
    const first = rows.length;
    for (let i = 0; i < lines.length; i++) {
      const found = heading(lines, i);
      if (found) {
        heads = found.heads;
        inTable = true;
        i = found.end - 1;
        loose.length = 0;
        continue;
      }
      if (!inTable) continue;
      const line = lines[i];
      const texts = line.map((w) => w.text);
      const whole = texts.join(" ");
      const moneyHeads = heads.filter((h) => ["debit", "credit", "amount", "balance"].includes(h.role));
      const dates = heads.filter((h) => h.role === "date");
      const money = amounts(line, Math.min(...moneyHeads.map((h) => h.x)) - 40);

      const used = new Set<Word>();
      const stamps: { head: Head; date: NonNullable<ReturnType<typeof dateAt>>; words: Word[] }[] = [];
      for (let t = 0; t < line.length; t++) {
        const date = dateAt(texts, t);
        if (!date || line[t].x > Math.max(...dates.map((h) => h.x + h.w)) + 25) continue;
        const group = line.slice(t, t + date.used);
        // A date inside the narration belongs to it.
        const box = { x: group[0].x, w: group.at(-1)!.x + group.at(-1)!.w - group[0].x };
        if (distance(nearest(heads, box), box) > 45 || nearest(heads, box).role !== "date") continue;
        stamps.push({ head: nearest(dates, box), date, words: group });
        group.forEach((w) => used.add(w));
        t += date.used - 1;
      }

      if (OPENING.test(whole) && money.length && !rows.length) {
        const last = money.at(-1)!;
        opening = last.mark === "dr" ? -Math.abs(last.paise) : last.paise;
        continue;
      }
      if (CLOSING.test(whole) && !(stamps.length && money.length > 1)) {
        inTable = false;
        continue;
      }
      if (stamps.length && money.length) {
        const main = stamps.find((s) => s.head.main) ?? stamps[0];
        const type = heads.find((h) => h.role === "type");
        const row: Raw = { date: main.date, text: [], ref: [], money, y: line[0].y, page, type: (type && line.find((w) => /^\(?(cr|dr|c|d|credit|debit)\.?\)?$/i.test(w.text) && nearest(heads, w) === type)?.text) ?? "" };
        rows.push(row);
        describe(row, line.filter((w) => !used.has(w)), true);
        if (rows.length === first + 1 && loose.length) above = true;
        // Lines above the first row of the page show that this bank centres its rows.
        if (above) for (const l of loose.splice(0)) attach(l, page, true);
        continue;
      }
      if (stamps.length && !FOOT.test(whole) && /\d\.\d{2}\b/.test(whole)) throw unread(whole);
      if (rows.length === first || above) loose.push({ line, y: line[0].y });
      else attach({ line, y: line[0].y }, page, false);
    }
    if (above) for (const l of loose) attach(l, page, true);

    function attach({ line, y }: { line: Word[]; y: number }, on: number, either: boolean) {
      const here = rows.filter((r) => r.page === on);
      if (!here.length) return;
      const row = either ? here.reduce((a, b) => (Math.abs(b.y - y) < Math.abs(a.y - y) ? b : a)) : here.at(-1)!;
      if (Math.abs(row.y - y) > 80 || FOOT.test(line.map((w) => w.text).join(" "))) return;
      describe(row, line, false, either && y < row.y);
    }
  });

  function describe(row: Raw, words: Word[], own: boolean, before = false) {
    const limit = Math.min(...heads.filter((h) => ["debit", "credit", "amount", "balance", "type"].includes(h.role)).map((h) => h.x));
    const firstDate = Math.min(...heads.filter((h) => h.role === "date").map((h) => h.x));
    const text: string[] = [];
    for (const word of words) {
      const near = nearest(heads, word);
      if (near.role === "date" && /^\d{4}$/.test(word.text) && row.date.year === 0) {
        row.date.year = Number(word.text);
        continue;
      }
      if (near.role === "date" && /^\d{4}$/.test(word.text) && !own) continue;
      if ((AMOUNT.test(word.text) && word.x + word.w > limit - 40) || word.x > limit + 5) continue;
      // The serial number in front of the date.
      if (own && word.x < firstDate - 5 && /^\d{1,5}$/.test(word.text)) continue;
      if (near.role === "ref" && /\d/.test(word.text)) row.ref.push(word.text);
      else text.push(word.text);
    }
    if (text.length) row.text[before ? "unshift" : "push"](text.join(" "));
  }

  if (!heads.length) throw new StatementError("No table with dates and balances was found. This works with bank account statements that show a balance after each transaction, not with credit card bills.");
  if (!rows.length) throw new StatementError("No transactions were found in this statement.");
  return check(rows, heads, opening);
}

const unread = (line: string) => new StatementError(`This line could not be read: “${line.slice(0, 90)}”. Nothing was saved, because a file with a missing transaction is worse than none.`);

const money = (paise: number) => (paise / 100).toLocaleString("en-IN", { minimumFractionDigits: 2 });

function check(rows: Raw[], heads: Head[], opening: number | null): Statement {
  const sides = heads.filter((h) => h.role === "debit" || h.role === "credit");
  const read = rows.map((row) => {
    const last = row.money.at(-1)!;
    const balance = last.mark === "dr" ? -Math.abs(last.paise) : last.paise;
    const moved = row.money.slice(0, -1).filter((m) => m.paise !== 0);
    const label = `${row.date.day}/${row.date.month}/${row.date.year || ""} ${row.text.join(" ")}`.trim();
    if (moved.length > 1 || row.date.year === 0) throw unread(label);
    if (!moved.length) return { row, balance, change: null, label };
    const [m] = moved;
    const side = m.mark || (/^\(?c/i.test(row.type) ? "cr" : /^\(?d/i.test(row.type) ? "dr" : sides.length === 2 ? (nearest(sides, m).role === "credit" ? "cr" : "dr") : m.paise < 0 ? "dr" : "");
    const change = side === "cr" ? Math.abs(m.paise) : side === "dr" ? -Math.abs(m.paise) : m.paise;
    return { row, balance, change, label };
  });

  const follow = (list: typeof read, start: number | null) => {
    let before = start;
    const entries: Entry[] = [];
    let from: number | null = start;
    for (const { row, balance, change, label } of list) {
      if (change === null) {
        // A row with only a balance, such as an opening line. It must match what came before it.
        if (before !== null && before !== balance) return { wrong: label, expected: before, balance };
        before = balance;
        from ??= balance;
        continue;
      }
      if (before !== null && before + change !== balance) return { wrong: label, expected: before + change, balance };
      from ??= balance - change;
      before = balance;
      const { day, month, year } = row.date;
      entries.push({ date: new Date(Date.UTC(year, month - 1, day)), text: row.text.join(" ").replace(/\s+/g, " ").trim(), ref: [...new Set(row.ref)].join(" "), change, balance });
    }
    return { entries, opening: from ?? 0 };
  };

  const forward = follow(read, opening);
  if ("entries" in forward && forward.entries) return done(forward.entries, forward.opening);
  // Some banks list the newest transaction first.
  const backward = follow([...read].reverse(), opening);
  if ("entries" in backward && backward.entries) return done(backward.entries, backward.opening);
  const { wrong, expected, balance } = forward as { wrong: string; expected: number; balance: number };
  throw new StatementError(
    `The balance after “${wrong.slice(0, 80)}” should be ${money(expected)}, but the statement says ${money(balance)}. Something in this layout was not read correctly, so nothing was saved.`,
  );
}

function done(entries: Entry[], opening: number): Statement {
  if (!entries.length) throw new StatementError("No transactions were found in this statement.");
  return { entries, opening };
}
