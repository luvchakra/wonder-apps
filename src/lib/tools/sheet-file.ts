import { strToU8, zipSync } from "fflate";
import type { Entry } from "./bank-parse";

// Letters XML can't hold are dropped.
const xml = (text: string) =>
  text.replace(/[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD]/g, "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);
const rupees = (paise: number) => (paise / 100).toFixed(2);
/** Excel counts days from the end of 1899. */
const serial = (date: Date) => date.getTime() / 86_400_000 + 25_569;
const day = (date: Date) => date.toISOString().slice(0, 10);

const HEAD = ["Date", "Description", "Reference", "Withdrawal", "Deposit", "Balance"];

/** A small Excel workbook: real dates and numbers, a fixed first row, and text that can never run as a formula. */
export function workbook(entries: Entry[]) {
  const cell = (at: string, text: string, style = 0) => `<c r="${at}" t="inlineStr"${style ? ` s="${style}"` : ""}><is><t xml:space="preserve">${xml(text)}</t></is></c>`;
  const number = (at: string, value: string | number, style: number) => `<c r="${at}" s="${style}"><v>${value}</v></c>`;
  const rows = [
    `<row r="1">${HEAD.map((h, i) => cell(`${"ABCDEF"[i]}1`, h, 3)).join("")}</row>`,
    ...entries.map((e, i) => {
      const r = i + 2;
      return `<row r="${r}">${number(`A${r}`, serial(e.date), 1)}${cell(`B${r}`, e.text)}${cell(`C${r}`, e.ref)}${e.change < 0 ? number(`D${r}`, rupees(-e.change), 2) : ""}${e.change > 0 ? number(`E${r}`, rupees(e.change), 2) : ""}${number(`F${r}`, rupees(e.balance), 2)}</row>`;
    }),
  ];
  const main = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const rel = "http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const top = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const files: Record<string, string> = {
    "[Content_Types].xml": `${top}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    "_rels/.rels": `${top}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    "xl/workbook.xml": `${top}<workbook ${main} xmlns:r="${rel}"><sheets><sheet name="Transactions" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    "xl/_rels/workbook.xml.rels": `${top}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="${rel}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${rel}/styles" Target="styles.xml"/></Relationships>`,
    "xl/styles.xml": `${top}<styleSheet ${main}><numFmts count="1"><numFmt numFmtId="164" formatCode="dd/mm/yyyy"/></numFmts><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="4" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs></styleSheet>`,
    "xl/worksheets/sheet1.xml": `${top}<worksheet ${main}><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="12" customWidth="1"/><col min="2" max="2" width="60" customWidth="1"/><col min="3" max="3" width="22" customWidth="1"/><col min="4" max="6" width="15" customWidth="1"/></cols><sheetData>${rows.join("")}</sheetData><autoFilter ref="A1:F${entries.length + 1}"/></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([name, text]) => [name, strToU8(text)])));
}

export function csv(entries: Entry[]) {
  // A leading = + - or @ would run as a formula when the file opens in a spreadsheet.
  const text = (value: string) => `"${(/^[=+\-@]/.test(value) ? `'${value}` : value).replace(/"/g, '""')}"`;
  const lines = entries.map((e) => [day(e.date), text(e.text), text(e.ref), e.change < 0 ? rupees(-e.change) : "", e.change > 0 ? rupees(e.change) : "", rupees(e.balance)].join(","));
  return `\uFEFF${[HEAD.join(","), ...lines].join("\r\n")}\r\n`;
}

/** Payment and receipt vouchers for Tally's Import Data. Money out debits the other ledger; money in credits it. */
export function tally(entries: Entry[], bank: string, other: string) {
  const line = (ledger: string, debit: boolean, paise: number) =>
    `<ALLLEDGERENTRIES.LIST><LEDGERNAME>${xml(ledger)}</LEDGERNAME><ISDEEMEDPOSITIVE>${debit ? "Yes" : "No"}</ISDEEMEDPOSITIVE><AMOUNT>${debit ? "-" : ""}${rupees(Math.abs(paise))}</AMOUNT></ALLLEDGERENTRIES.LIST>`;
  const vouchers = entries.map((e) => {
    const kind = e.change < 0 ? "Payment" : "Receipt";
    const note = [e.text, e.ref].filter(Boolean).join(" Ref ");
    const date = day(e.date).replace(/-/g, "");
    const lines = e.change < 0 ? line(other, true, e.change) + line(bank, false, e.change) : line(other, false, e.change) + line(bank, true, e.change);
    return `<TALLYMESSAGE xmlns:UDF="TallyUDF"><VOUCHER VCHTYPE="${kind}" ACTION="Create"><DATE>${date}</DATE><EFFECTIVEDATE>${date}</EFFECTIVEDATE><NARRATION>${xml(note)}</NARRATION><VOUCHERTYPENAME>${kind}</VOUCHERTYPENAME><PARTYLEDGERNAME>${xml(other)}</PARTYLEDGERNAME>${lines}</VOUCHER></TALLYMESSAGE>`;
  });
  return `<?xml version="1.0" encoding="UTF-8"?>\n<ENVELOPE><HEADER><TALLYREQUEST>Import Data</TALLYREQUEST></HEADER><BODY><IMPORTDATA><REQUESTDESC><REPORTNAME>Vouchers</REPORTNAME></REQUESTDESC><REQUESTDATA>\n${vouchers.join("\n")}\n</REQUESTDATA></IMPORTDATA></BODY></ENVELOPE>\n`;
}
