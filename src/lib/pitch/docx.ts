import "server-only";
import { AlignmentType, BorderStyle, Document, ExternalHyperlink, Footer, HeadingLevel, LevelFormat, Packer, PageNumber, Paragraph, ShadingType, Table, TableCell, TableRow, TextRun, WidthType, type ParagraphChild } from "docx";
import { palette } from "./palette";
import type { Pack } from "./schema";

/**
 * The written material as Word files. It understands what the documents use: headings, bold,
 * links, bullets, numbered lists and tables. Anything else stays as plain text.
 */
const TEXT_W = 9638; // A4 less 2 cm margins, in twentieths of a point

export async function buildDocx(p: Pack, title: string, markdown: string, stamp: string, compact = false): Promise<Buffer> {
  const c = palette(p.theme);
  const body = compact ? 20 : 21;
  const gap = compact ? 80 : 120;

  const inline = (s: string, o: { bold?: boolean; color?: string } = {}): ParagraphChild[] =>
    s.split(/(\*\*[^*]+\*\*|\[To add: [^\]]+\]|\[[^\]]+\]\(https?:\/\/[^)\s]+\))/).filter(Boolean).map((t) => {
      const link = /^\[([^\]]+)\]\((https?:\/\/[^)\s]+)\)$/.exec(t);
      if (link) return new ExternalHyperlink({ link: link[2], children: [new TextRun({ text: link[1], color: c.accent, underline: {} })] });
      if (t.startsWith("[To add: ")) return new TextRun({ text: t, bold: true, color: c.gap });
      if (t.startsWith("**") && t.length > 4) return new TextRun({ text: t.slice(2, -2), bold: true, color: o.color ?? c.ink });
      return new TextRun({ text: t, ...o });
    });

  const children: (Paragraph | Table)[] = [new Paragraph({ heading: HeadingLevel.TITLE, children: [new TextRun(title)] })];
  const rows = markdown.replaceAll("\r", "").split("\n");
  let lists = 0;
  for (let i = 0; i < rows.length; i++) {
    const s = rows[i].trim();
    if (!s) continue;
    const h = /^(#{1,4})\s+(.*)$/.exec(s);
    if (h) {
      children.push(new Paragraph({ heading: h[1].length <= 2 ? HeadingLevel.HEADING_1 : HeadingLevel.HEADING_2, children: inline(h[2]) }));
    } else if (s.startsWith("|")) {
      const cells: string[][] = [];
      for (; i < rows.length && rows[i].trim().startsWith("|"); i++) if (!/^\|[\s:|-]+\|$/.test(rows[i].trim())) cells.push(rows[i].trim().slice(1, -1).split("|").map((x) => x.trim()));
      i--;
      const n = cells[0].length;
      const width = Math.floor(TEXT_W / n);
      const line = { style: BorderStyle.SINGLE, size: 4, color: c.line };
      const none = { style: BorderStyle.NONE, size: 0, color: "auto" };
      children.push(
        new Table({
          width: { size: width * n, type: WidthType.DXA },
          columnWidths: Array(n).fill(width),
          rows: cells.map((r, y) => new TableRow({ tableHeader: y === 0, cantSplit: true, children: r.map((x) => new TableCell({ width: { size: width, type: WidthType.DXA }, borders: { top: none, left: none, right: none, bottom: line }, margins: { top: 70, bottom: 70, left: 100, right: 100 }, ...(y === 0 ? { shading: { type: ShadingType.CLEAR, fill: c.dark, color: "auto" } } : {}), children: [new Paragraph({ children: inline(x, y === 0 ? { bold: true, color: "FFFFFF" } : {}) })] })) })),
        }),
        new Paragraph({ spacing: { after: gap }, children: [] }),
      );
    } else if (/^[-*]\s+/.test(s)) {
      children.push(new Paragraph({ numbering: { reference: "dots", level: 0 }, spacing: { after: gap / 2 }, children: inline(s.replace(/^[-*]\s+/, "")) }));
    } else if (/^\d+\.\s+/.test(s)) {
      if (!/^\d+\.\s+/.test(rows[i - 1]?.trim() ?? "")) lists++;
      children.push(new Paragraph({ numbering: { reference: "numbers", level: 0, instance: lists }, spacing: { after: gap / 2 }, children: inline(s.replace(/^\d+\.\s+/, "")) }));
    } else children.push(new Paragraph({ spacing: { after: gap }, children: inline(s) }));
  }

  const level = (format: (typeof LevelFormat)[keyof typeof LevelFormat], text: string) => [{ level: 0, format, text, alignment: AlignmentType.LEFT, style: { paragraph: { indent: { left: 400, hanging: 280 } } } }];
  const doc = new Document({
    creator: "WonderApps",
    title: `${p.name}: ${title}`,
    numbering: { config: [{ reference: "dots", levels: level(LevelFormat.BULLET, "•") }, { reference: "numbers", levels: level(LevelFormat.DECIMAL, "%1.") }] },
    styles: {
      default: {
        document: { run: { font: "Arial", size: body, color: "333A45" }, paragraph: { spacing: { line: compact ? 252 : 276 } } },
        title: { run: { font: "Arial", size: compact ? 40 : 48, bold: true, color: c.ink }, paragraph: { spacing: { after: compact ? 100 : 200 } } },
        heading1: { run: { font: "Arial", size: compact ? 23 : 28, bold: true, color: c.accent }, paragraph: { spacing: { before: compact ? 160 : 300, after: compact ? 50 : 100 }, keepNext: true } },
        heading2: { run: { font: "Arial", size: 23, bold: true, color: c.ink }, paragraph: { spacing: { before: 200, after: 80 }, keepNext: true } },
      },
    },
    sections: [
      {
        properties: { page: { size: { width: 11906, height: 16838 }, margin: { top: compact ? 850 : 1134, bottom: compact ? 850 : 1134, left: 1134, right: 1134, footer: 450 } } },
        footers: { default: new Footer({ children: [new Paragraph({ children: [new TextRun({ text: `${p.name}  ·  ${stamp}  ·  `, size: 16, color: c.muted }), new TextRun({ children: [PageNumber.CURRENT], size: 16, color: c.muted })] })] }) },
        children,
      },
    ],
  });
  return Packer.toBuffer(doc);
}
