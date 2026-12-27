import { degrees, PDFCheckBox, PDFDropdown, PDFName, PDFOptionList, PDFRadioGroup, PDFTextField, rgb, StandardFonts, type PDFFont } from "@cantoo/pdf-lib";
import { canvasOf, toBlob } from "./image";
import { openPdf, pdfBlob } from "./pdf";
import { UserError } from "./ui";

type Point = [number, number];
/** Something the visitor put on a page. Points are PDF points, already turned with the page. */
export type Mark =
  | { page: number; kind: "text"; text: string; size: number; from: Point; to: Point; down: Point }
  | { page: number; kind: "lines"; lines: Point[][]; width: number };
/** A form's own box: text, or the name of the chosen state for tick boxes and round buttons. */
export type Answer = { name: string; value: string; page: number; box?: { from: Point; to: Point; down: Point; size: number } };

const INK = rgb(0.06, 0.1, 0.24);

export async function savePdf(file: File, marks: Mark[], answers: Answer[], lock: boolean) {
  const doc = await openPdf(file);
  const font = await doc.embedFont(StandardFonts.Helvetica);
  const known = new Set(font.getCharacterSet());
  const plain = (text: string) => [...text].every((c) => c === "\n" || known.has(c.codePointAt(0)!));

  /** Letters a PDF's built-in font lacks (Hindi and most other scripts) go in as a sharp picture. */
  const write = async (page: number, text: string, size: number, from: Point, to: Point, down: Point) => {
    const target = doc.getPage(page);
    const angle = Math.atan2(to[1] - from[1], to[0] - from[0]);
    const turn = degrees((angle * 180) / Math.PI);
    const length = Math.hypot(down[0] - from[0], down[1] - from[1]) || 1;
    const below: Point = [(down[0] - from[0]) / length, (down[1] - from[1]) / length];
    let row = 0;
    for (const line of text.split("\n")) {
      const top = row++ * size * 1.2;
      if (!line.trim()) continue;
      if (plain(line)) {
        const at = top + size * 0.946;
        target.drawText(line, { x: from[0] + below[0] * at, y: from[1] + below[1] * at, size, font, color: INK, rotate: turn });
        continue;
      }
      const picture = await drawn(line);
      const image = await doc.embedPng(await picture.png.arrayBuffer());
      const at = top + size * 1.6;
      target.drawImage(image, { x: from[0] + below[0] * at, y: from[1] + below[1] * at, width: (picture.width / picture.height) * size * 2, height: size * 2, rotate: turn });
    }
  };

  if (answers.length) {
    const form = doc.getForm();
    for (const answer of answers) {
      const field = form.getFieldMaybe(answer.name);
      if (!field) continue;
      try {
        if (field instanceof PDFTextField) {
          const ok = plain(answer.value);
          // The screen shows letters that fit the box; a form with no size of its own, or a huge one, wouldn't.
          const given = Number(/([\d.]+)\s+Tf/.exec(field.acroField.getDefaultAppearance() ?? "")?.[1]);
          if (answer.box && !(given > 0 && given <= answer.box.size)) field.setFontSize(answer.box.size);
          field.setText(ok ? answer.value : "");
          if (!ok && answer.box) await write(answer.page, answer.value, answer.box.size, answer.box.from, answer.box.to, answer.box.down);
        } else if (field instanceof PDFCheckBox || field instanceof PDFRadioGroup) {
          const states = field.acroField.getWidgets().map((w) => w.getOnValue());
          // A form may list readable names beside its boxes' own; the viewer reports whichever it finds.
          const named = field.acroField.getExportValues()?.findIndex((v) => v.decodeText() === answer.value) ?? -1;
          const state = states.find((v) => v?.decodeText() === answer.value) ?? states[named];
          if (!state && answer.value !== "Off") throw new Error("No such choice");
          field.acroField.setValue(state && answer.value !== "Off" ? state : PDFName.of("Off"));
        } else if (field instanceof PDFDropdown || field instanceof PDFOptionList) {
          if (answer.value) field.select(answer.value);
          else field.clear();
        }
      } catch (error) {
        console.warn("Form box could not be filled", error);
        throw new UserError(`The box “${answer.name}” didn’t take “${answer.value.slice(0, 40)}”. Leave it empty and put your words on the page instead.`);
      }
    }
    if (lock) form.flatten();
    else form.updateFieldAppearances(font as PDFFont);
  }
  for (const mark of marks) {
    if (mark.kind === "text") await write(mark.page, mark.text, mark.size, mark.from, mark.to, mark.down);
    else
      for (const line of mark.lines)
        for (let i = 1; i < line.length; i++)
          doc.getPage(mark.page).drawLine({ start: { x: line[i - 1][0], y: line[i - 1][1] }, end: { x: line[i][0], y: line[i][1] }, thickness: mark.width, color: INK, lineCap: 1 });
  }
  return pdfBlob(doc);
}

/** One line as a picture twice as tall as its letters. */
async function drawn(line: string) {
  const px = 64;
  const font = `${px}px Arial, sans-serif`;
  const probe = canvasOf(1, 1).ctx;
  probe.font = font;
  const { canvas, ctx } = canvasOf(probe.measureText(line).width + 8, px * 2);
  ctx.font = font;
  ctx.fillStyle = "#0f1a3d";
  // The writing line sits where write() puts it for ordinary text: 0.946 below the top, which is 0.4 down the picture.
  ctx.fillText(line, 0, px * (0.4 + 0.946));
  return { png: await toBlob(canvas, "image/png"), width: canvas.width, height: canvas.height };
}
