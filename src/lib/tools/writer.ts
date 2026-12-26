import { PDFDocument, rgb, StandardFonts, type PDFFont, type PDFImage, type PDFPage } from "@cantoo/pdf-lib";
import { canvasOf, toBlob } from "./image";

const WIDTH = 595.28;
const HEIGHT = 841.89;
export const MARGIN = 42;
/** Dots drawn for each PDF point when the device's own fonts are needed. */
const SHARP = 3;
const RIGHT_TO_LEFT = /[\u0590-\u08ff\ufb1d-\ufdff\ufe70-\ufeff]/;
const INVISIBLE = /[\u0000-\u0008\u000b-\u001f\u007f\u200b\u200e\u200f\u202a-\u202e\u2060\u2066-\u2069\ufeff]/g;

export type Color = [number, number, number];
export type Style = { size?: number; bold?: boolean; color?: Color };
type Run = { text: string; plain: boolean };

const color = ([r, g, b]: Color) => rgb(r / 255, g / 255, b / 255);

/**
 * Writes text down A4 pages. Latin text becomes ordinary PDF text that can be searched. Hindi, emoji and
 * every other script are drawn with the device's own fonts and placed as small pictures, because a PDF's
 * built-in fonts have no letters for them.
 */
export class Writer {
  page!: PDFPage;
  /** Distance from the top of the page. */
  y = MARGIN;
  private seen = new Map<string, { image: PDFImage; width: number }>();
  private probe = canvasOf(1, 1).ctx;
  private letters: Set<number>;

  private constructor(
    readonly doc: PDFDocument,
    private regular: PDFFont,
    private strong: PDFFont,
  ) {
    this.letters = new Set(regular.getCharacterSet());
  }
  static async create() {
    const doc = await PDFDocument.create();
    return new Writer(doc, await doc.embedFont(StandardFonts.Helvetica), await doc.embedFont(StandardFonts.HelveticaBold));
  }

  readonly inner = WIDTH - MARGIN * 2;
  get room() {
    return HEIGHT - MARGIN - this.y;
  }
  newPage() {
    this.page = this.doc.addPage([WIDTH, HEIGHT]);
    this.y = MARGIN;
  }

  private font = (size: number, bold: boolean) => `${bold ? 700 : 400} ${size}px "Noto Sans", system-ui, -apple-system, "Segoe UI", Roboto, Arial, sans-serif`;
  private known = (text: string) => [...text].every((c) => this.letters.has(c.codePointAt(0)!));

  private runs(line: string): Run[] {
    if (this.known(line)) return [{ text: line, plain: true }];
    if (RIGHT_TO_LEFT.test(line)) return [{ text: line, plain: false }];
    const out: Run[] = [];
    for (const text of line.match(/\s+|\S+/g) ?? []) {
      const last = out.at(-1);
      const plain = /^\s/.test(text) ? (last?.plain ?? true) : this.known(text);
      if (last?.plain === plain) last.text += text;
      else out.push({ text, plain });
    }
    return out;
  }
  private runWidth(run: Run, size: number, bold: boolean) {
    if (run.plain) return (bold ? this.strong : this.regular).widthOfTextAtSize(run.text, size);
    this.probe.font = this.font(size * SHARP, bold);
    return this.probe.measureText(run.text).width / SHARP;
  }
  width(line: string, { size = 10, bold = false }: Style = {}) {
    return this.runs(line).reduce((sum, run) => sum + this.runWidth(run, size, bold), 0);
  }

  /** Splits text into lines no wider than `max`, breaking inside a word only when it can't fit on a line. */
  wrap(text: string, max: number, style: Style = {}) {
    const lines: string[] = [];
    for (const paragraph of text.replace(/\r\n?/g, "\n").replace(/\t/g, "    ").replace(INVISIBLE, "").replace(/[\u00a0\u202f]/g, " ").split("\n")) {
      let line = "";
      let wide = 0;
      for (const word of paragraph.match(/\s+|\S+/g) ?? []) {
        const w = this.width(word, style);
        if (wide + w <= max) [line, wide] = [line + word, wide + w];
        else if (/^\s/.test(word)) continue;
        else {
          if (line.trim()) lines.push(line.trimEnd());
          [line, wide] = [word, w];
          if (w > max) {
            [line, wide] = ["", 0];
            for (const letter of letters(word)) {
              const l = this.width(letter, style);
              if (wide + l > max && line) {
                lines.push(line);
                [line, wide] = ["", 0];
              }
              [line, wide] = [line + letter, wide + l];
            }
          }
        }
      }
      lines.push(line.trimEnd());
    }
    return lines;
  }

  /** Writes one line whose top is at `y` (from the top of the page). */
  async line(text: string, x: number, y: number, { size = 10, bold = false, color: ink = [22, 24, 29] }: Style = {}) {
    for (const run of this.runs(text)) {
      if (run.plain) this.page.drawText(run.text, { x, y: HEIGHT - y - size, size, font: bold ? this.strong : this.regular, color: color(ink) });
      else if (run.text.trim()) {
        const { image, width } = await this.picture(run.text, size, bold, ink);
        this.page.drawImage(image, { x, y: HEIGHT - y - size * 1.5, width, height: size * 2 });
      }
      x += this.runWidth(run, size, bold);
    }
  }
  /** Text as a clear picture twice as tall as the letters, with the writing line three quarters down. */
  private async picture(text: string, size: number, bold: boolean, ink: Color) {
    const key = [text, size, bold, ink].join("|");
    let found = this.seen.get(key);
    if (!found) {
      const width = this.runWidth({ text, plain: false }, size, bold) + 2;
      const { canvas, ctx } = canvasOf(width * SHARP, size * 2 * SHARP);
      ctx.font = this.font(size * SHARP, bold);
      ctx.direction = RIGHT_TO_LEFT.test(text) ? "rtl" : "ltr";
      ctx.textAlign = "left";
      ctx.fillStyle = `rgb(${ink.join(" ")})`;
      ctx.fillText(text, 0, size * 1.5 * SHARP);
      const png = await toBlob(canvas, "image/png");
      found = { image: await this.doc.embedPng(await png.arrayBuffer()), width: canvas.width / SHARP };
      this.seen.set(key, found);
    }
    return found;
  }

  box(x: number, y: number, width: number, height: number, fill: Color) {
    this.page.drawRectangle({ x, y: HEIGHT - y - height, width, height, color: color(fill) });
  }
  image(image: PDFImage, x: number, y: number, width: number, height: number) {
    this.page.drawImage(image, { x, y: HEIGHT - y - height, width, height });
  }

  /** Text from the current position down, over as many pages as it needs. */
  async paragraph(text: string, style: Style & { leading?: number } = {}) {
    const step = (style.size ?? 10) * (style.leading ?? 1.4);
    for (const line of this.wrap(text, this.inner, style)) {
      if (this.room < step) this.newPage();
      if (line) await this.line(line, MARGIN, this.y, style);
      this.y += step;
    }
  }
}

/** Letters as people see them, so an emoji or a joined Hindi letter is never cut in two. */
const letters = (word: string) => ("Segmenter" in Intl ? [...new Intl.Segmenter().segment(word)].map((s) => s.segment) : [...word]);

/** Lets the page stay responsive during a long job. */
export const breathe = () => new Promise((done) => setTimeout(done));
