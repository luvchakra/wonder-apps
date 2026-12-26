import type { PDFDocumentProxy, PDFPageProxy } from "pdfjs-dist";
import type { TextItem } from "pdfjs-dist/types/src/display/api";
import type { Word } from "./words";
import { UserError } from "./ui";

/** Opens a PDF for reading its words and drawing its pages. */
export async function readPdf(file: File, password?: string): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = `/pdfjs/pdf.worker.min.mjs?v=${pdfjs.version}`;
  try {
    return await pdfjs.getDocument({
      data: await file.arrayBuffer(),
      password,
      cMapUrl: "/pdfjs/cmaps/",
      standardFontDataUrl: "/pdfjs/standard_fonts/",
      wasmUrl: "/pdfjs/wasm/",
      // The site's security policy allows no WebAssembly; pdf.js has a plain script for each decoder.
      useWasm: false,
    }).promise;
  } catch (error) {
    if ((error as Error)?.name === "PasswordException")
      throw new UserError(password ? `That password doesn’t open ${file.name}. Check capital letters and spaces, then try again.` : `${file.name} is password-protected. Type its password and try again.`);
    throw new UserError(`${file.name} could not be opened as a PDF.`);
  }
}

/** Every word group on the page with its place, measured from the top left in PDF points. */
export async function wordsOf(page: PDFPageProxy): Promise<Word[]> {
  const view = page.getViewport({ scale: 1 });
  const { items } = await page.getTextContent();
  return items
    .filter((item): item is TextItem => "str" in item && item.str.trim() !== "")
    .map((item) => {
      const [x, base] = view.convertToViewportPoint(item.transform[4], item.transform[5]);
      const height = item.height || Math.hypot(item.transform[2], item.transform[3]);
      return { text: item.str.trim(), x, y: base - height, w: item.width, h: height };
    });
}
