import { degrees, EncryptedPDFError, PDFDict, PDFDocument, PDFName, PDFStream } from "@cantoo/pdf-lib";
import { decode, flat, needsTurning, toBlob } from "./image";
import { UserError } from "./ui";

export const pdfBlob = async (doc: PDFDocument) => new Blob([(await doc.save()) as BlobPart], { type: "application/pdf" });

/** Half a download can still open, with pages missing and nobody told. A whole PDF ends with these marks. */
async function checkWhole(file: File) {
  const end = new TextDecoder("latin1").decode(await file.slice(-4096).arrayBuffer());
  if (!/%%EOF|startxref/.test(end) && (await file.slice(0, 1024).text()).includes("%PDF"))
    throw new UserError(`${file.name} is cut short, as if its download stopped early. Download it again and add the new copy.`);
}

/** True when a locked PDF asks nobody for a password: its lock only forbids changes, and we respect that. */
async function opensFreely(file: File) {
  try {
    await PDFDocument.load(await file.arrayBuffer(), { password: "", updateMetadata: false });
    return true;
  } catch {
    return false;
  }
}

export async function openPdf(file: File) {
  await checkWhole(file);
  let doc: PDFDocument;
  try {
    doc = await PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false });
    // A file that was cut short can load and still have no pages to count.
    doc.getPageCount();
  } catch (error) {
    if (error instanceof EncryptedPDFError || /encrypt|password/i.test(String(error)))
      throw new UserError(
        (await opensFreely(file))
          ? `${file.name} opens without a password, but its maker locked it against changes. Ask them for a copy without that lock.`
          : `${file.name} is password-protected. Save a copy without the password, then add that copy.`,
      );
    throw new UserError(`${file.name} could not be opened as a PDF.`);
  }
  return doc;
}

/** A copy that opens without a password. Null when the PDF never asked for one. */
export async function unlock(file: File, password: string) {
  await checkWhole(file);
  const bytes = await file.arrayBuffer();
  const open = (given?: string) => PDFDocument.load(bytes, { password: given, updateMetadata: false });
  try {
    await open();
    return null;
  } catch (error) {
    if (!(error instanceof EncryptedPDFError)) throw new UserError(`${file.name} could not be opened as a PDF.`);
  }
  try {
    const doc = await open(password);
    // The library leaves the old file's index and lock details behind as spare parts, and some readers would
    // then still take the copy for a locked one.
    for (const [ref, object] of doc.context.enumerateIndirectObjects()) {
      const dict = object instanceof PDFStream ? object.dict : object instanceof PDFDict ? object : null;
      const isIndex = dict?.get(PDFName.of("Type")) === PDFName.of("XRef");
      const isLock = dict?.get(PDFName.of("Filter")) === PDFName.of("Standard") && dict.has(PDFName.of("O")) && dict.has(PDFName.of("U"));
      if (isIndex || isLock) doc.context.delete(ref);
    }
    return doc;
  } catch (error) {
    if (/password/i.test(String(error)) && (await opensFreely(file)))
      throw new UserError(`${file.name} opens without a password, but its maker locked it against changes. Only the password they set for that lock removes it.`);
    if (/password/i.test(String(error))) throw new UserError(`That password doesn’t open ${file.name}. Check capital letters and spaces, then try again.`);
    throw error;
  }
}

/** One page of exactly the given size in millimetres, filled by a JPG. */
export async function printPage(jpg: Blob, widthMm: number, heightMm: number) {
  const doc = await PDFDocument.create();
  const [width, height] = [(widthMm / 25.4) * 72, (heightMm / 25.4) * 72];
  doc.addPage([width, height]).drawImage(await doc.embedJpg(await jpg.arrayBuffer()), { x: 0, y: 0, width, height });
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

/** Told how much is done, from 0 to 1, before each step. */
type Step = (part: number) => Promise<void>;

export async function merge(files: File[], step: Step) {
  const out = await PDFDocument.create();
  for (const [i, file] of files.entries()) {
    await step(i / files.length);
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

export async function extract(file: File, groups: number[][], step: Step) {
  const doc = await openPdf(file);
  keepAnswers(doc);
  const results: Blob[] = [];
  for (const [i, pages] of groups.entries()) {
    await step(i / groups.length);
    const out = await PDFDocument.create();
    for (const page of await out.copyPages(doc, pages)) out.addPage(page);
    results.push(await pdfBlob(out));
  }
  return results;
}

const PAPER = { a4: [595.28, 841.89], letter: [612, 792] } as const;

export async function imagesToPdf(files: File[], paper: "a4" | "letter" | "image", margin: number, step: Step) {
  const doc = await PDFDocument.create();
  for (const [i, file] of files.entries()) {
    await step(i / files.length);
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
