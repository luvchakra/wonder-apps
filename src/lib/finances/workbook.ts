import { strToU8, zipSync } from "fflate";
import { appName, CATEGORIES, CREDIT, GST, METHODS, number, PAID_BY, REPEATS, STATES, type Bill, type Entry, type Lock, type Revision } from "./schema";
import { changes, expected, gstMonths, happened, inRupees, inYear, missing, monthName, rupees, summarize, taxDay, yearName } from "./sums";

/** The accountant's Excel file: every transaction with its tax parts, GST by month, totals, what is missing, and every change. */
type Cell = string | number | null | { day: string } | { money: number | null };
export type Sheet = { name: string; rows: Cell[][] };
const money = (minor: number | null): Cell => ({ money: minor });
const day = (d: string): Cell => (d ? { day: d } : null);

export const fileOf = (e: Entry, b: Bill, i: number) => `${number(e.no)}${i ? `-${i + 1}` : ""} ${b.name.replace(/[^\w.() -]+/g, "_").slice(-80)}`;

export function sheets(all: Entry[], bills: Bill[], history: { changes: Revision[]; locks: Lock[] }, year: number, today: string): Sheet[] {
  const entries = all.filter((e) => (e.state !== "planned" || happened(e)) && (inYear(e.date, year) || (happened(e) && inYear(taxDay(e), year)))).sort((a, b) => a.date.localeCompare(b.date) || a.no - b.no);
  const filesOf = (e: Entry) => bills.filter((b) => b.entry === e.id);
  const live = entries.filter((e) => e.state !== "cancelled");
  const numbers = new Set(entries.map((e) => e.no));
  const last = new Map<string, Revision["data"]>();
  const log = history.changes.map((r) => { const text = changes(last.get(r.entry), r.data); last.set(r.entry, r.data); return { ...r, text }; });
  const apps = [...new Set(all.map((e) => e.app))];
  const totals = (list: Entry[]) => summarize(list, year, today);
  return [
    { name: "Read me", rows: [
      [`Accounts for the financial year ${yearName(year)} (1 April ${year} to 31 March ${year + 1})`],
      [`Made on`, day(today)],
      [],
      ["Transactions", "Every payment and receipt, and every bill received and not yet paid. Cancelled ones stay listed, with the reason, and are in no total."],
      ["GST by month", "Rupee totals by the date on the bill. An entry whose GST isn't checked, or without a rupee amount, is only counted in the last column."],
      ["By app", "What each app cost and earned. Costs shared by all apps are on their own line and are not divided."],
      ["Upcoming", "Costs expected in the next 12 months. Expected amounts, not bills."],
      ["Missing", "What is still needed for each transaction."],
      ["Changes", "Every change to these entries: who, when and what."],
      [],
      ["Amounts in another currency were turned into rupees with what the bank took, never with an estimated rate."],
      ["The bills are in the folder next to this file, named by the transaction's number."],
    ] },
    { name: "Transactions", rows: [
      ["Number", "Status", "Date paid", "Money", "App", "Paid to or from", "What for", "Kind", "Bill number", "Bill date", "GSTIN", "SAC or HSN", "Currency", "Bill amount", "Amount in rupees", "GST", "Before tax (₹)", "IGST (₹)", "CGST (₹)", "SGST (₹)", "Claim the GST", "TDS", "Paid from", "How", "Payment reference", "Bill files", "Note", "Why cancelled"],
      ...entries.map((e): Cell[] => {
        const r = inRupees(e);
        return [number(e.no), e.state === "planned" ? "Billed, not paid" : STATES[e.state], e.state === "planned" ? null : day(e.date), e.dir === "out" ? "Out" : "In", appName(e.app), e.party, e.title, CATEGORIES[e.category], e.billNo, day(e.billDate), e.gstin, e.sac, e.currency, money(e.amount), money(rupees(e)), GST[e.gst],
          ...(e.gst === "charged" || e.gst === "reverse" ? [money(r?.taxable ?? null), money(r?.igst ?? null), money(r?.cgst ?? null), money(r?.sgst ?? null)] : [null, null, null, null]),
          e.gst === "charged" || e.gst === "reverse" ? CREDIT[e.credit] : "", e.tds ? money(e.tds) : null, PAID_BY[e.paidBy], METHODS[e.method], e.ref, filesOf(e).map((b, i) => fileOf(e, b, i)).join(", "), e.note, e.reason];
      }),
    ] },
    { name: "GST by month", rows: [
      ["Month", "Bought: before tax", "Bought: IGST", "Bought: CGST", "Bought: SGST", "Bought: GST to claim", "Reverse charge: before tax", "Reverse charge: IGST to pay", "Reverse charge: CGST to pay", "Reverse charge: SGST to pay", "Reverse charge: GST to claim", "Sold: before tax", "Sold: IGST", "Sold: CGST", "Sold: SGST", "Entries left out"],
      ...gstMonths(live, year).map((m): Cell[] => [monthName(m.month), ...[m.bought.taxable, m.bought.igst, m.bought.cgst, m.bought.sgst, m.bought.claim, m.reverse.taxable, m.reverse.igst, m.reverse.cgst, m.reverse.sgst, m.reverse.claim, m.sold.taxable, m.sold.igst, m.sold.cgst, m.sold.sgst].map(money), m.open]),
    ] },
    { name: "By app", rows: [
      ["App", "Paid (₹)", "Received (₹)", "Expected in the next 12 months (₹)", "Running cost per month (₹)", "Not in these: amounts without rupees"],
      ...[...apps.map((a): [string, Entry[]] => [appName(a), all.filter((e) => e.app === a)]), ["Total", all] as [string, Entry[]]].map(([name, list]): Cell[] => {
        const s = totals(list);
        const other = Object.entries(s.spent.other).map(([c, n]) => `${c} ${(n / 100).toFixed(2)}`).join(", ");
        return [name, money(s.spent.inr), money(s.received.inr), money(s.year.inr), money(s.monthly.inr), other];
      }),
    ] },
    { name: "Upcoming", rows: [
      ["Expected on", "Money", "App", "Paid to or from", "What for", "Kind", "Repeats", "Currency", "Amount", "Expected in rupees"],
      ...expected(all, `${Number(today.slice(0, 4)) + 1}${today.slice(4)}`).map((e): Cell[] => [day(e.date), e.dir === "out" ? "Out" : "In", appName(e.app), e.party, e.title, CATEGORIES[e.category], REPEATS[e.repeat], e.currency, money(e.amount), money(rupees(e))]),
    ] },
    { name: "Missing", rows: [
      ["Number", "Date", "Paid to or from", "What for", "Still needed"],
      ...live.flatMap((e): Cell[][] => { const m = missing(e, bills); return m.length ? [[number(e.no), day(e.date), e.party, e.title, m.join(", ")]] : []; }),
    ] },
    { name: "Changes", rows: [
      ["When (UTC)", "Who", "Number", "What"],
      ...[...log.filter((r) => numbers.has(r.no)).map((r) => ({ at: r.at, row: [r.actor, number(r.no), r.text] })), ...history.locks.map((l) => ({ at: l.at, row: [l.actor, "", l.locked_to ? `Closed the books up to ${l.locked_to}` : "Opened the books again"] }))]
        .sort((a, b) => a.at.localeCompare(b.at)).map((x): Cell[] => [x.at.slice(0, 19).replace("T", " "), ...x.row]),
    ] },
  ];
}

const xml = (s: string) => s.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const letters = (n: number): string => (n > 25 ? letters(Math.floor(n / 26) - 1) : "") + String.fromCharCode(65 + (n % 26));
const shown = (c: Cell) => (c === null ? "" : typeof c === "object" ? ("day" in c ? "00/00/0000" : "00,00,000.00") : String(c));

/** Real dates and numbers; text is stored as text, so it can never run as a formula. */
export function workbook(list: Sheet[]): Uint8Array {
  const TOP = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const MAIN = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const REL = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const PACK = "http://schemas.openxmlformats.org/package/2006";
  const TYPE = "application/vnd.openxmlformats-officedocument.spreadsheetml";
  const cell = (c: Cell, at: string, head: boolean) => {
    if (c === null || c === "") return "";
    if (typeof c === "number") return `<c r="${at}"><v>${c}</v></c>`;
    if (typeof c === "string") return `<c r="${at}" t="inlineStr"${head ? ' s="3"' : ""}><is><t xml:space="preserve">${xml(c)}</t></is></c>`;
    if ("day" in c) return `<c r="${at}" s="1"><v>${Date.parse(c.day) / 86_400_000 + 25_569}</v></c>`;
    return c.money === null ? "" : `<c r="${at}" s="2"><v>${(c.money / 100).toFixed(2)}</v></c>`;
  };
  const sheet = ({ name, rows }: Sheet) => {
    const table = name !== "Read me";
    const count = Math.max(...rows.map((r) => r.length));
    const cols = Array.from({ length: count }, (_, i) => `<col min="${i + 1}" max="${i + 1}" width="${Math.min(table ? 50 : 24, Math.max(10, ...rows.map((r) => shown(r[i] ?? null).length + 2)))}" customWidth="1"/>`).join("");
    const body = rows.map((r, y) => `<row r="${y + 1}">${r.map((c, x) => cell(c, `${letters(x)}${y + 1}`, y === 0 || (!table && x === 0 && r.length > 1))).join("")}</row>`).join("");
    return `${TOP}<worksheet ${MAIN}>${table ? '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' : ""}<cols>${cols}</cols><sheetData>${body}</sheetData>${table && rows.length > 1 ? `<autoFilter ref="A1:${letters(count - 1)}${rows.length}"/>` : ""}</worksheet>`;
  };
  const files: Record<string, string> = {
    "[Content_Types].xml": `${TOP}<Types xmlns="${PACK}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="${TYPE}.sheet.main+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="${TYPE}.worksheet+xml"/>`).join("")}<Override PartName="/xl/styles.xml" ContentType="${TYPE}.styles+xml"/></Types>`,
    "_rels/.rels": `${TOP}<Relationships xmlns="${PACK}/relationships"><Relationship Id="rId1" Type="${REL}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${TOP}<workbook ${MAIN} xmlns:r="${REL}"><sheets>${list.map((s, i) => `<sheet name="${xml(s.name)}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${TOP}<Relationships xmlns="${PACK}/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${REL}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="${REL}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${TOP}<styleSheet ${MAIN}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
  };
  list.forEach((s, i) => { files[`xl/worksheets/sheet${i + 1}.xml`] = sheet(s); });
  return zipSync(Object.fromEntries(Object.entries(files).map(([p, t]) => [p, strToU8(t)])));
}
