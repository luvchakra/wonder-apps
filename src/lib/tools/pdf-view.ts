import type { PDFDocumentProxy, PageViewport } from "pdfjs-dist";
import { canvasOf } from "./image";
import { el, run } from "./ui";

export async function openForView(file: File): Promise<PDFDocumentProxy> {
  const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
  pdfjs.GlobalWorkerOptions.workerSrc = `/pdfjs/pdf.worker.min.mjs?v=${pdfjs.version}`;
  return pdfjs.getDocument({
    data: await file.arrayBuffer(),
    cMapUrl: "/pdfjs/cmaps/",
    standardFontDataUrl: "/pdfjs/standard_fonts/",
    wasmUrl: "/pdfjs/wasm/",
    // The site's security policy allows no WebAssembly on pages; pdf.js has a plain script for each decoder.
    useWasm: false,
  }).promise;
}

/** Shows one page at a time with buttons to turn it. `shown` runs after each page is on screen. */
export class PageViewer {
  pdf: PDFDocumentProxy | null = null;
  /** Counted from 1. */
  current = 1;
  /** The page at one dot for each PDF point. */
  view!: PageViewport;
  private rendering = 0;

  constructor(
    private root: HTMLElement,
    private shown: () => void | Promise<void>,
    /** Leaves the form's own boxes undrawn, for a tool that puts live ones there. */
    private hideForms = false,
  ) {
    el(root, "[data-prev]").addEventListener("click", () => this.turn(-1));
    el(root, "[data-next]").addEventListener("click", () => this.turn(1));
  }

  async open(pdf: PDFDocumentProxy) {
    void this.pdf?.loadingTask.destroy();
    this.pdf = pdf;
    this.current = 1;
    await this.show();
  }

  private turn(by: number) {
    if (!this.pdf || this.current + by < 1 || this.current + by > this.pdf.numPages) return;
    this.current += by;
    void run(this.root, null, () => this.show());
  }

  private async show() {
    const { pdf, root } = this;
    if (!pdf) return;
    const mine = ++this.rendering;
    el(root, "[data-where]").textContent = `Page ${this.current} of ${pdf.numPages}`;
    el<HTMLButtonElement>(root, "[data-prev]").disabled = this.current === 1;
    el<HTMLButtonElement>(root, "[data-next]").disabled = this.current === pdf.numPages;
    const page = await pdf.getPage(this.current);
    const plain = page.getViewport({ scale: 1 });
    const sharp = page.getViewport({ scale: Math.min(4, 1400 / Math.max(plain.width, 1)) });
    const { canvas } = canvasOf(sharp.width, sharp.height);
    // 2 is pdf.js's ENABLE_FORMS: fields that can be filled are left out of the picture.
    await page.render({ canvas, viewport: sharp, annotationMode: this.hideForms ? 2 : 1 }).promise;
    if (mine !== this.rendering) return;
    this.view = plain;
    const target = el<HTMLCanvasElement>(root, "[data-page]");
    target.width = canvas.width;
    target.height = canvas.height;
    target.getContext("2d")!.drawImage(canvas, 0, 0);
    target.dataset.shown = String(this.current);
    await this.shown();
  }
}
