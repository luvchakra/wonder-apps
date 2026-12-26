import { degrees, EncryptedPDFError, PDFDocument } from "@cantoo/pdf-lib";
import { decode, flat, needsTurning, toBlob } from "./image";
import { UserError } from "./ui";

export const pdfBlob = async (doc: PDFDocument) => new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });

export async function openPdf(file: File) {
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
  } catch (error) {
    if (error instanceof EncryptedPDFError || /encrypt|password/i.test(String(error)))
      throw new UserError(`${file.name} is password-protected. Save a copy without the password, then add that copy.`);
    throw new UserError(`${file.name} could not be opened as a PDF.`);
  }
  return doc;
}

/** Copied pages lose their form, so turn the answers into page content first. */
function keepAnswers(doc: PDFDocument) {
  try {
    const form = doc.getForm();
    if (form.getFields().length) form.flatten();
  } catch (error) {
    console.warn("Form could not be flattened", error);
  }
}

export async function merge(files: File[]) {
  const out = await PDFDocument.create();
  for (const file of files) {
    const doc = await openPdf(file);
    keepAnswers(doc);
    for (const page of await out.copyPages(doc, doc.getPageIndices())) out.addPage(page);
  }
  return out;
}

/** Reads "1-3, 5" as zero-based page numbers, in the order typed. */
export function parsePages(text: string, total: number) {
  const pages: number[] = [];
  for (const part of text
    .split(",")
    .map((p) => p.trim())
    .filter(Boolean)) {
    const match = /^(\d+)(?:\s*[-–]\s*(\d+))?$/.exec(part);
    if (!match) throw new UserError(`“${part}” isn’t a page number. Write pages like 1-3, 5.`);
    const from = Number(match[1]);
    const to = Number(match[2] ?? match[1]);
    if (Math.min(from, to) < 1 || Math.max(from, to) > total)
      throw new UserError(`“${part}” is outside this PDF, which has ${total} ${total === 1 ? "page" : "pages"}.`);
    for (let p = from; from <= to ? p <= to : p >= to; p += from <= to ? 1 : -1) pages.push(p - 1);
  }
  if (!pages.length) throw new UserError("Type the pages you want, such as 1-3, 5.");
  return pages;
}

export async function extract(file: File, groups: number[][]) {
  const doc = await openPdf(file);
  keepAnswers(doc);
  const results: Blob[] = [];
  for (const pages of groups) {
    const out = await PDFDocument.create();
    for (const page of await out.copyPages(doc, pages)) out.addPage(page);
    results.push(await pdfBlob(out));
  }
  return results;
}

const PAPER = { a4: [595.28, 841.89], letter: [612, 792] } as const;

export async function imagesToPdf(files: File[], paper: "a4" | "letter" | "image", margin: number) {
  const doc = await PDFDocument.create();
  for (const file of files) {
    const image = await embed(doc, file);
    // 96 pixels per inch, the same size a browser would show it.
    const natural = image.scale(0.75);
    let [width, height]: readonly [number, number] = [natural.width + margin * 2, natural.height + margin * 2];
    if (paper !== "image") {
      const [short, long] = PAPER[paper];
      [width, height] = image.width > image.height ? [long, short] : [short, long];
    }
    const box = paper === "image" ? natural : image.scaleToFit(width - margin * 2, height - margin * 2);
    doc.addPage([width, height]).drawImage(image, {
      x: (width - box.width) / 2,
      y: (height - box.height) / 2,
      width: box.width,
      height: box.height,
    });
  }
  return doc;
}

async function embed(doc: PDFDocument, file: File) {
  const bytes = new Uint8Array(await file.arrayBuffer());
  const isJpg = bytes[0] === 0xff && bytes[1] === 0xd8;
  const isPng = bytes[0] === 0x89 && bytes[1] === 0x50;
  try {
    if (isJpg && !needsTurning(bytes)) return await doc.embedJpg(bytes);
    if (isPng) return await doc.embedPng(bytes);
  } catch {
    // Unusual variant: fall through and let the browser read it.
  }
  const picture = await decode(file);
  const jpg = await toBlob(flat(picture), "image/jpeg", 0.92);
  picture.close();
  return doc.embedJpg(await jpg.arrayBuffer());
}

export type Stamp = {
  page: number;
  png: Blob;
  /** Bottom-left and bottom-right corners as seen on screen, in PDF points. */
  left: [number, number];
  right: [number, number];
  /** Height divided by width. */
  ratio: number;
};

export async function stamp(file: File, stamps: Stamp[]) {
  const doc = await openPdf(file);
  const images = new Map<Blob, Awaited<ReturnType<typeof doc.embedPng>>>();
  for (const s of stamps) {
    let image = images.get(s.png);
    if (!image) images.set(s.png, (image = await doc.embedPng(await s.png.arrayBuffer())));
    const dx = s.right[0] - s.left[0];
    const dy = s.right[1] - s.left[1];
    const width = Math.hypot(dx, dy);
    doc.getPage(s.page).drawImage(image, {
      x: s.left[0],
      y: s.left[1],
      width,
      height: width * s.ratio,
      rotate: degrees((Math.atan2(dy, dx) * 180) / Math.PI),
    });
  }
  return doc;
}
