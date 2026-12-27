import { grid } from "./sheet-file";
import { numberIn } from "./page-layout";

/** The rows of the text box: one line each, with a tab between columns. */
export const rowsOf = (text: string) => text.replace(/\s+$/, "").split("\n").map((line) => line.split("\t").map((cell) => cell.trim()));

export const excelFile = (text: string) => grid(rowsOf(text).map((row) => row.map((cell) => numberIn(cell) ?? cell)), "Page");

/** A Word file: paragraphs, and a real table wherever lines have columns. */
export async function wordFile(text: string): Promise<Blob> {
  const { Document, Packer, Paragraph, Table, TableCell, TableRow, TextRun, WidthType } = await import("docx");
  // Word picks the second font for Hindi letters.
  const font = { ascii: "Calibri", hAnsi: "Calibri", cs: "Nirmala UI", eastAsia: "Calibri" };
  const paragraph = (words: string, after: number) => new Paragraph({ spacing: { after }, children: [new TextRun({ text: words.replace(/[\u0000-\u0008\u000b-\u001f]/g, ""), font, size: 22 })] });
  const children: (InstanceType<typeof Paragraph> | InstanceType<typeof Table>)[] = [];
  const rows = rowsOf(text);
  for (let i = 0; i < rows.length; i++) {
    if (rows[i].length < 2) {
      if (rows[i][0]) children.push(paragraph(rows[i][0], rows[i + 1]?.[0] === "" ? 160 : 0));
      continue;
    }
    const table = [rows[i]];
    while (rows[i + 1]?.length > 1) table.push(rows[++i]);
    const columns = Math.max(...table.map((row) => row.length));
    children.push(
      new Table({
        width: { size: 100, type: WidthType.PERCENTAGE },
        rows: table.map((row) => new TableRow({ children: Array.from({ length: columns }, (_, c) => new TableCell({ children: [paragraph(row[c] ?? "", 0)] })) })),
      }),
      paragraph("", 0),
    );
  }
  return Packer.toBlob(new Document({ sections: [{ children }] }));
}
