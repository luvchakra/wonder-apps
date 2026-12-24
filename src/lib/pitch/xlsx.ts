import "server-only";
import JSZip from "jszip";
import { CASES, monthLabel, runModel, summary } from "./model";
import { palette } from "./palette";
import type { Pack } from "./schema";

/**
 * The financial model as a workbook with live formulas: change a blue number on Inputs and
 * everything follows. Each formula also carries its current value (from model.ts), so previews on
 * a phone show numbers too. Written directly, because the usual libraries for this carry known
 * security problems.
 */
type Cell = { v?: number | string; f?: string; s?: Style };
type Style = "text" | "title" | "note" | "head" | "bold" | "inMoney" | "inPct" | "inNum" | "money" | "pct" | "num" | "boldMoney" | "inText";
type Sheet = { name: string; widths: number[]; rows: (Cell | null)[][]; freeze?: number; extra?: string };

const ORDER: Style[] = ["text", "title", "note", "head", "bold", "inMoney", "inPct", "inNum", "money", "pct", "num", "boldMoney", "inText"];
const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
const col = (i: number) => String.fromCharCode(65 + i);
const c = (v: number | string, s: Style = "text"): Cell => ({ v, s });
const fx = (f: string, v: number | string, s: Style = "money"): Cell => ({ f, v, s });

export function sheets(p: Pack): Sheet[] {
  const a = p.model;
  const m = runModel(a);
  const s = summary(a);
  const blank: null[] = [];
  const pick = (range: string) => `INDEX(Inputs!${range},Inputs!$B$4)`;

  const inputs: Sheet = {
    name: "Inputs",
    widths: [46, 16, 16, 16, 70],
    rows: [
      [c(`${p.name}: financial model`, "title")],
      [c("Change the blue numbers. Everything else follows. These are working assumptions, not results: replace each with a measured number as soon as there is one.", "note")],
      blank,
      [c("Case to show (1, 2 or 3)", "bold"), c(1, "inNum"), null, null, c("1 is the plan, 2 is slow growth, 3 is AI costing twice as much", "note")],
      [c("Cases", "head"), c("New customers ×", "head"), c("Leavers ×", "head"), c("AI cost ×", "head"), c("", "head")],
      ...CASES.map((k, i) => [c(`${i + 1}. ${k.name}`), c(k.customers, "inNum"), c(k.churn, "inNum"), c(k.ai, "inNum")]),
      blank,
      [c("Customers and price", "head"), c("Year 1", "head"), c("Year 2", "head"), c("Year 3", "head"), c("Where it comes from", "head")],
      [c(`Average price per ${a.customer} a month, before GST (₹)`), c(a.price, "inMoney"), null, null, c(a.priceNote, "note")],
      [c("New customers in the first month"), c(a.firstNew, "inNum"), null, null, c("Assumption", "note")],
      [c("Growth in new customers, month on month"), ...a.growth.map((g) => c(g, "inPct")), c("Assumption", "note")],
      [c("Customers who leave each month"), c(a.churn, "inPct"), null, null, c("Assumption. Measure this first", "note")],
      [c("Cost to win one customer (₹)"), c(a.acquisition, "inMoney"), null, null, c("Assumption", "note")],
      blank,
      [c("Cost to serve", "head"), c("", "head"), c("", "head"), c("", "head"), c("", "head")],
      [c("Payment fees, share of revenue"), c(a.feePct, "inPct"), null, null, c("Assumption: a typical gateway fee plus GST on it", "note")],
      [c("AI and hosting per customer a month (₹)"), c(a.aiCost, "inMoney"), null, null, c("Assumption. Replace with the measured bill", "note")],
      [c("Support per customer a month (₹)"), c(a.supportCost, "inMoney"), null, null, c("Assumption", "note")],
      blank,
      [c("People and running costs", "head"), c("Year 1", "head"), c("Year 2", "head"), c("Year 3", "head"), c("", "head")],
      [c("People on the payroll"), ...a.people.map((x) => c(x, "inNum")), c("Assumption", "note")],
      [c("Average monthly cost per person (₹)"), c(a.salary, "inMoney"), null, null, c("Assumption, all costs included", "note")],
      [c("Other running costs a month (₹)"), ...a.overhead.map((x) => c(x, "inMoney")), c("Assumption: tools, accounting, legal, office", "note")],
      [c("One-off set-up cost (₹)"), c(a.setup, "inMoney"), null, null, c("Assumption: company, legal review, security review", "note")],
    ],
    extra: '<dataValidations count="1"><dataValidation type="whole" allowBlank="0" showErrorMessage="1" errorTitle="Case" error="Type 1, 2 or 3" sqref="B4"><formula1>1</formula1><formula2>3</formula2></dataValidation></dataValidations>',
  };

  const heads = ["No.", "Month", "Year", "New", "Left", "Customers", "Revenue", "Cost to serve", "Gross profit", "Winning customers", "People", "Running costs", "Result", "Cash so far", "Pays for itself"];
  const last = m.length + 1;
  const pays = m.map((_, i) => m.slice(i).every((x) => x.net >= 0));
  const monthly: Sheet = {
    name: "Monthly",
    widths: [6, 12, 7, 10, 10, 12, 15, 15, 15, 18, 15, 15, 15, 16, 14],
    freeze: 1,
    rows: [
      heads.map((h) => c(h, "head")),
      ...m.map((x, i) => {
        const r = i + 2;
        return [
          c(i + 1, "num"),
          c(monthLabel(a.start, i)),
          fx(`INT((A${r}-1)/12)+1`, x.year + 1, "num"),
          fx(i ? `D${r - 1}*(1+INDEX(Inputs!$B$13:$D$13,C${r}))` : `Inputs!$B$12*${pick("$B$6:$B$8")}`, x.added, "num"),
          fx(i ? `F${r - 1}*MIN(1,Inputs!$B$14*${pick("$C$6:$C$8")})` : "0", x.lost, "num"),
          fx(i ? `F${r - 1}+D${r}-E${r}` : `D${r}-E${r}`, x.customers, "num"),
          fx(`F${r}*Inputs!$B$11`, x.revenue),
          fx(`G${r}*Inputs!$B$18+F${r}*(Inputs!$B$19*${pick("$D$6:$D$8")}+Inputs!$B$20)`, x.direct),
          fx(`G${r}-H${r}`, x.gross),
          fx(`D${r}*Inputs!$B$15`, x.marketing),
          fx(`INDEX(Inputs!$B$23:$D$23,C${r})*Inputs!$B$24`, x.team),
          fx(`INDEX(Inputs!$B$25:$D$25,C${r})${i ? "" : "+Inputs!$B$26"}`, x.overhead),
          fx(`I${r}-J${r}-K${r}-L${r}`, x.net, "boldMoney"),
          fx(i ? `N${r - 1}+M${r}` : `M${r}`, x.cash, "boldMoney"),
          fx(r === last ? `IF(M${r}>=0,1,0)` : `IF(AND(M${r}>=0,O${r + 1}=1),1,0)`, pays[i] ? 1 : 0, "num"),
        ];
      }),
    ],
  };

  const by = (column: string) => (y: number) => `SUMIF(Monthly!$C$2:$C$${last},${y + 1},Monthly!$${column}$2:$${column}$${last})`;
  const yearRow = (label: string, f: (y: number) => string, v: (y: number) => number, style: Style = "money"): Cell[] => [c(label), ...[0, 1, 2].map((y) => fx(f(y), v(y), style))];
  const ys = s.years;
  const yearly: Sheet = {
    name: "Yearly",
    widths: [46, 18, 18, 18],
    rows: [
      [c("Three years at a glance", "title")],
      [c("In rupees, for the case chosen on Inputs. Not a forecast of results.", "note")],
      blank,
      [c("", "head"), c("Year 1", "head"), c("Year 2", "head"), c("Year 3", "head")],
      yearRow("Customers at the end of the year", (y) => `Monthly!$F$${y * 12 + 13}`, (y) => ys[y].customers, "num"),
      yearRow("Revenue", by("G"), (y) => ys[y].revenue),
      yearRow("Gross profit", by("I"), (y) => ys[y].gross),
      yearRow("Gross margin", (y) => `IF(${col(y + 1)}6=0,0,${col(y + 1)}7/${col(y + 1)}6)`, (y) => ys[y].margin, "pct"),
      yearRow("Winning customers, people and running costs", (y) => `${by("J")(y)}+${by("K")(y)}+${by("L")(y)}`, (y) => ys[y].costs),
      yearRow("Result for the year", (y) => `${col(y + 1)}7-${col(y + 1)}9`, (y) => ys[y].net, "boldMoney"),
      blank,
      [c("Most cash needed before it pays for itself", "bold"), fx(`MAX(0,-MIN(Monthly!$N$2:$N$${last}))`, s.need, "boldMoney")],
      [c("Month when that happens", "bold"), fx(`INDEX(Monthly!$B$2:$B$${last},MATCH(MIN(Monthly!$N$2:$N$${last}),Monthly!$N$2:$N$${last},0))`, s.lowest, "bold")],
      [c("First month it pays for itself, and stays so", "bold"), fx(`IFERROR(INDEX(Monthly!$B$2:$B$${last},MATCH(1,Monthly!$O$2:$O$${last},0)),"After year 3")`, s.breakEven ?? "After year 3", "bold")],
      [c(`Left each month from one ${a.customer}`, "bold"), fx(`Inputs!$B$11*(1-Inputs!$B$18)-Inputs!$B$19*${pick("$D$6:$D$8")}-Inputs!$B$20`, s.marginPerCustomer, "boldMoney")],
    ],
  };

  const gives = (f: string) => fx(`IF(OR(B4="",B5=""),"",${f})`, "", "pct");
  const owner: Sheet = {
    name: "Ownership",
    widths: [46, 20, 70],
    rows: [
      [c("What a round does to ownership", "title")],
      [c("Fill the blue cells once you have decided. Nothing here is a proposal.", "note")],
      [c("", "head"), c("", "head"), c("", "head")],
      [c("Money raised (₹)"), { s: "inMoney" }, c("Your decision", "note")],
      [c("Value of the company before the money (₹)"), { s: "inMoney" }, c("Your decision. Take advice first", "note")],
      [c("Shares kept for future staff"), c(0.1, "inPct"), c("Assumption: many investors ask for about 10%", "note")],
      [c("Investors own"), gives("B4/(B4+B5)")],
      [c("Kept for staff"), gives("B6")],
      [c("Founder owns"), gives("1-B7-B8")],
      [c("Value of the company after the money (₹)"), fx('IF(OR(B4="",B5=""),"",B4+B5)', "", "money")],
    ],
  };
  return [inputs, monthly, yearly, owner];
}

function sheetXml(s: Sheet) {
  const cell = (x: Cell | null, r: number, i: number) => {
    if (!x) return "";
    const ref = `r="${col(i)}${r}" s="${ORDER.indexOf(x.s ?? "text")}"`;
    if (x.v === undefined && !x.f) return `<c ${ref}/>`;
    const f = x.f ? `<f>${esc(x.f)}</f>` : "";
    if (typeof x.v === "number") return `<c ${ref}>${f}<v>${x.v}</v></c>`;
    return x.f ? `<c ${ref} t="str">${f}<v>${esc(x.v ?? "")}</v></c>` : `<c ${ref} t="inlineStr"><is><t xml:space="preserve">${esc(x.v ?? "")}</t></is></c>`;
  };
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0" showGridLines="0">${s.freeze ? `<pane xSplit="2" ySplit="${s.freeze}" topLeftCell="C${s.freeze + 1}" activePane="bottomRight" state="frozen"/>` : ""}</sheetView></sheetViews><cols>${s.widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join("")}</cols><sheetData>${s.rows.map((r, i) => `<row r="${i + 1}">${r.map((x, j) => cell(x, i + 1, j)).join("")}</row>`).join("")}</sheetData>${s.extra ?? ""}<pageSetup orientation="landscape" paperSize="9" fitToHeight="0"/></worksheet>`;
}

function stylesXml(accent: string, dark: string) {
  const RS = "[$₹-4009]#,##0;[Red]-[$₹-4009]#,##0";
  const font = (o: string) => `<font>${o}<name val="Arial"/></font>`;
  const xf = (num: number, f: number, fill: number, wrap = false) => `<xf numFmtId="${num}" fontId="${f}" fillId="${fill}" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1"${wrap ? ' applyAlignment="1"><alignment wrapText="1" vertical="center"/></xf>' : "/>"}`;
  const by: Record<Style, string> = {
    text: xf(0, 0, 0), title: xf(0, 1, 0), note: xf(0, 2, 0), head: xf(0, 3, 2, true), bold: xf(0, 4, 0),
    inMoney: xf(164, 5, 3), inPct: xf(165, 5, 3), inNum: xf(166, 5, 3), money: xf(164, 0, 0), pct: xf(165, 0, 0), num: xf(3, 0, 0), boldMoney: xf(164, 4, 0), inText: xf(0, 5, 3),
  };
  return `<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><numFmts count="3"><numFmt numFmtId="164" formatCode="${esc(RS)}"/><numFmt numFmtId="165" formatCode="0.0%"/><numFmt numFmtId="166" formatCode="#,##0.##"/></numFmts><fonts count="6">${font('<sz val="10"/><color rgb="FF333A45"/>')}${font(`<b/><sz val="16"/><color rgb="FF${accent}"/>`)}${font('<i/><sz val="10"/><color rgb="FF6B7280"/>')}${font('<b/><sz val="10"/><color rgb="FFFFFFFF"/>')}${font('<b/><sz val="10"/><color rgb="FF111827"/>')}${font('<sz val="10"/><color rgb="FF0000FF"/>')}</fonts><fills count="4"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FF${dark}"/></patternFill></fill><fill><patternFill patternType="solid"><fgColor rgb="FFFFF9DB"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="${ORDER.length}">${ORDER.map((k) => by[k]).join("")}</cellXfs></styleSheet>`;
}

export async function buildXlsx(p: Pack): Promise<Buffer> {
  const list = sheets(p);
  const t = palette(p.theme);
  const zip = new JSZip();
  const xmlHead = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  zip.file("[Content_Types].xml", `${xmlHead}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${list.map((_, i) => `<Override PartName="/xl/worksheets/sheet${i + 1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join("")}</Types>`);
  zip.file("_rels/.rels", `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`);
  zip.file("xl/workbook.xml", `${xmlHead}<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="${rel}"><sheets>${list.map((s, i) => `<sheet name="${s.name}" sheetId="${i + 1}" r:id="rId${i + 1}"/>`).join("")}</sheets><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>`);
  zip.file("xl/_rels/workbook.xml.rels", `${xmlHead}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${list.map((_, i) => `<Relationship Id="rId${i + 1}" Type="${rel}/worksheet" Target="worksheets/sheet${i + 1}.xml"/>`).join("")}<Relationship Id="rId${list.length + 1}" Type="${rel}/styles" Target="styles.xml"/></Relationships>`);
  zip.file("xl/styles.xml", stylesXml(t.accent, t.dark));
  list.forEach((s, i) => zip.file(`xl/worksheets/sheet${i + 1}.xml`, sheetXml(s)));
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}
