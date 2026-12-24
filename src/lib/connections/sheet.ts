/**
 * Reads an .xlsx or .csv file into rows of text. Runs in the browser (the preview) and on the
 * server (the upload), so both see the same thing; nothing here stores, logs or sends anything.
 * Only cell values are read: no formulas, macros or external links are ever evaluated.
 */

export type Sheet = { name: string; rows: string[][]; hyperlinks: number };
export class SheetError extends Error {}

export const MAX_FILE_BYTES = 2_000_000;
const MAX_UNPACKED = 40_000_000;
const MAX_CELLS = 200_000;
const MAX_COLUMNS = 200;

const utf8 = (b: Uint8Array) => new TextDecoder().decode(b);

export async function readSheets(bytes: Uint8Array, fileName: string): Promise<Sheet[]> {
  if (bytes.length > MAX_FILE_BYTES) throw new SheetError("That file is larger than 2 MB.");
  const sheets = bytes[0] === 0x50 && bytes[1] === 0x4b ? await readXlsx(bytes) : readOther(bytes, fileName);
  if (sheets.reduce((n, s) => n + s.rows.reduce((m, r) => m + r.length, 0), 0) > MAX_CELLS) throw new SheetError("That file has too many cells.");
  const filled = sheets.map((s) => ({ ...s, rows: trimRows(s.rows) })).filter((s) => s.rows.length);
  if (!filled.length) throw new SheetError("That file has no filled cells.");
  return filled;
}

function readOther(bytes: Uint8Array, fileName: string): Sheet[] {
  // The container of both old .xls files and password-protected .xlsx files.
  if (bytes[0] === 0xd0 && bytes[1] === 0xcf) throw new SheetError("That file is password-protected or in the old .xls format. Save it as a normal .xlsx file and choose it again.");
  if (!/\.csv$/i.test(fileName)) throw new SheetError("Choose an Excel (.xlsx) or .csv file.");
  return [{ name: "Sheet 1", rows: parseCsv(utf8(bytes)), hyperlinks: 0 }];
}

/** Drops empty rows and the empty cells at the end of each row. */
function trimRows(rows: string[][]): string[][] {
  return rows
    .map((r) => {
      let end = r.length;
      while (end && !r[end - 1]?.trim()) end--;
      return Array.from({ length: end }, (_, i) => (r[i] ?? "").trim());
    })
    .filter((r) => r.length);
}

export function parseCsv(text: string): string[][] {
  const rows: string[][] = [[]];
  let cell = "";
  let quoted = false;
  const src = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < src.length; i++) {
    const c = src[i];
    if (quoted) {
      if (c === '"' && src[i + 1] === '"') { cell += '"'; i++; }
      else if (c === '"') quoted = false;
      else cell += c;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === ",") { rows[rows.length - 1].push(cell); cell = ""; }
    else if (c === "\n") { rows[rows.length - 1].push(cell.replace(/\r$/, "")); cell = ""; rows.push([]); }
    else cell += c;
  }
  rows[rows.length - 1].push(cell);
  return rows;
}

/* ---------- .xlsx: a zip of XML files ---------- */

async function unzip(bytes: Uint8Array, wanted: (name: string) => boolean): Promise<Map<string, string>> {
  const bad = () => new SheetError("That file couldn't be read. Open it in Excel, save it as .xlsx and try again.");
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let end = bytes.length - 22;
  while (end >= 0 && v.getUint32(end, true) !== 0x06054b50) end--;
  if (end < 0) throw bad();
  const out = new Map<string, string>();
  let budget = MAX_UNPACKED;
  try {
    let at = v.getUint32(end + 16, true);
    for (let n = v.getUint16(end + 10, true); n > 0; n--) {
      if (v.getUint32(at, true) !== 0x02014b50) throw bad();
      const method = v.getUint16(at + 10, true);
      const size = v.getUint32(at + 20, true);
      const nameLength = v.getUint16(at + 28, true);
      const local = v.getUint32(at + 42, true);
      const name = utf8(bytes.subarray(at + 46, at + 46 + nameLength));
      at += 46 + nameLength + v.getUint16(at + 30, true) + v.getUint16(at + 32, true);
      if (!wanted(name)) continue;
      const start = local + 30 + v.getUint16(local + 26, true) + v.getUint16(local + 28, true);
      const packed = bytes.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw bad();
      const plain = method === 0 ? packed : await inflate(packed, budget);
      budget -= plain.length;
      if (budget < 0) throw new SheetError("That file is too large once unpacked.");
      out.set(name, utf8(plain));
    }
  } catch (e) {
    throw e instanceof SheetError ? e : bad();
  }
  return out;
}

/** Stops as soon as the output passes the limit, so a small file can't unpack into a huge one. */
async function inflate(packed: Uint8Array, limit: number): Promise<Uint8Array> {
  const reader = new Blob([packed as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw")).getReader();
  const parts: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    size += value.length;
    if (size > limit) {
      await reader.cancel();
      throw new SheetError("That file is too large once unpacked.");
    }
    parts.push(value);
  }
  const out = new Uint8Array(size);
  let at = 0;
  for (const p of parts) { out.set(p, at); at += p.length; }
  return out;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };
const decode = (s: string) =>
  s.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|(amp|lt|gt|quot|apos));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()];
    const code = hex ? parseInt(hex, 16) : Number(dec);
    return code <= 0x10ffff ? String.fromCodePoint(code) : all;
  });
const attr = (tag: string, name: string) => {
  const m = new RegExp(`(?:^|\\s)${name}="([^"]*)"`).exec(tag);
  return m ? decode(m[1]) : null;
};
/** The text of an <si> or <is>: every run joined, without phonetic hints. */
const richText = (xml: string) => [...xml.replace(/<rPh\b[\s\S]*?<\/rPh>/g, "").matchAll(/<t(?:\s[^>]*)?>([^<]*)<\/t>/g)].map((m) => decode(m[1])).join("");
/** Files written by some tools prefix every element (<x:row>); drop the prefix. */
const plainTags = (xml: string) => xml.replace(/<(\/?)[A-Za-z][\w-]*:(?=[A-Za-z])/g, "<$1");

function columnOf(ref: string | null, fallback: number): number {
  const letters = ref && /^[A-Z]{1,3}/.exec(ref)?.[0];
  if (!letters) return fallback;
  return [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1;
}

async function readXlsx(bytes: Uint8Array): Promise<Sheet[]> {
  const files = await unzip(bytes, (n) => /^xl\/(workbook\.xml|sharedStrings\.xml|_rels\/workbook\.xml\.rels|worksheets\/[^/]+\.xml)$/.test(n));
  const get = (n: string) => plainTags(files.get(n) ?? "");
  const book = get("xl/workbook.xml");
  if (!book) throw new SheetError("Choose an Excel (.xlsx) or .csv file.");
  const shared = [...get("xl/sharedStrings.xml").matchAll(/<si(?:\s[^>]*)?(?:\/>|>([\s\S]*?)<\/si>)/g)].map((m) => richText(m[1] ?? ""));
  const targets = new Map([...get("xl/_rels/workbook.xml.rels").matchAll(/<Relationship\s([^>]*)>/g)].map((m) => [attr(m[1], "Id"), attr(m[1], "Target")]));
  const sheets: Sheet[] = [];
  for (const m of book.matchAll(/<sheet\s([^>]*)>/g)) {
    const target = targets.get(attr(m[1], "r:id"));
    if (!target) continue;
    const xml = get(target.startsWith("/") ? target.slice(1) : `xl/${target}`);
    const rows: string[][] = [];
    for (const r of xml.matchAll(/<row(?:\s[^>]*)?>([\s\S]*?)<\/row>/g)) {
      const row: string[] = [];
      for (const c of r[1].matchAll(/<c(\s[^>]*?)?(?:\/>|>([\s\S]*?)<\/c>)/g)) {
        const col = columnOf(attr(c[1] ?? "", "r"), row.length);
        if (col >= MAX_COLUMNS) continue;
        const type = attr(c[1] ?? "", "t");
        const inner = c[2] ?? "";
        const value = /<v(?:\s[^>]*)?>([^<]*)<\/v>/.exec(inner)?.[1] ?? "";
        while (row.length < col) row.push("");
        row[col] = type === "s" ? (shared[Number(value)] ?? "") : type === "inlineStr" ? richText(inner) : type === "b" ? (value === "1" ? "TRUE" : "FALSE") : decode(value);
      }
      rows.push(row);
    }
    sheets.push({ name: attr(m[1], "name") ?? `Sheet ${sheets.length + 1}`, rows, hyperlinks: (xml.match(/<hyperlink\s/g) ?? []).length });
  }
  return sheets;
}
