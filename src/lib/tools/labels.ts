import { degrees, PDFDocument } from "@cantoo/pdf-lib";
import type { PDFDocumentProxy } from "pdfjs-dist";
import { canvasOf } from "./image";
import { courier, inkBox, invoiceTop, picking, products, sortOrders, type Order } from "./label-parse";
import { pdfBlob } from "./pdf";
import { readPdf, wordsOf } from "./reader";
import { download, el, onFiles, run, say, UserError, working } from "./ui";

type Box = { left: number; right: number; top: number; bottom: number };
type Label = Order & { file: number; page: number; box: Box; cut: boolean };

const MM = 72 / 25.4;
const SHEETS = {
  "4x6": { page: [288, 432], across: 1, down: 1, edge: 6 },
  a4: { page: [595.28, 841.89], across: 2, down: 2, edge: 10 },
} as const;

export function mountLabels(root: HTMLElement) {
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const paper = el<HTMLSelectElement>(root, "[data-paper]");
  const sort = el<HTMLSelectElement>(root, "[data-sort]");
  const lower = el<HTMLInputElement>(root, "[data-lower]");
  const preview = el<HTMLCanvasElement>(root, "[data-page]");
  let opened: { file: File; pdf: PDFDocumentProxy }[] = [];
  let labels: Label[] = [];
  let drawing = 0;

  /** The label's box after the visitor moved its bottom edge. */
  const boxOf = (label: Label): Box => ({ ...label.box, bottom: Math.max(label.box.top + 40, label.box.bottom + Number(lower.value) * MM) });

  onFiles(root, (files) =>
    run(root, go, async () => {
      await working(root, "Reading the labels…", 0);
      const next: typeof opened = [];
      const found: Label[] = [];
      let onlyInvoice = 0;
      for (const [i, file] of files.entries()) {
        const pdf = await readPdf(file);
        next.push({ file, pdf });
        for (let n = 1; n <= pdf.numPages; n++) {
          await working(root, `Reading page ${n} of ${pdf.numPages}${files.length > 1 ? `, file ${i + 1} of ${files.length}` : ""}…`, (i + (n - 1) / pdf.numPages) / files.length);
          const page = await pdf.getPage(n);
          if (page.rotate % 360) throw new UserError(`Page ${n} of ${file.name} is turned sideways. Download the labels again as the marketplace gives them.`);
          const view = page.getViewport({ scale: 1 });
          const words = await wordsOf(page);
          const invoice = invoiceTop(words, view.height);
          if (invoice === 0) {
            onlyInvoice++;
            continue;
          }
          const { canvas, ctx } = canvasOf(view.width, view.height);
          await page.render({ canvas, viewport: view }).promise;
          const box = inkBox(ctx.getImageData(0, 0, canvas.width, canvas.height).data, canvas.width, canvas.height, invoice ?? canvas.height);
          page.cleanup();
          if (!box) continue;
          const above = words.filter((w) => w.y + w.h / 2 < (invoice ?? view.height));
          found.push({ file: next.length - 1, page: n, box, cut: invoice !== null, products: products(above), courier: courier(above) });
        }
      }
      if (!found.length) throw new UserError("No label was found. Add the label PDF from your seller panel, not a photo or a separate invoice.");
      opened.forEach(({ pdf }) => pdf.loadingTask.destroy());
      [opened, labels] = [next, found];
      el(root, "[data-work]").hidden = false;
      summary(onlyInvoice);
      await show();
    }),
  );

  function summary(onlyInvoice: number) {
    const count = labels.length;
    const unread = labels.filter((l) => !l.products.length).length;
    const whole = labels.filter((l) => !l.cut).length;
    el(root, "[data-loaded]").textContent = `${count} ${count === 1 ? "label" : "labels"} found`;
    const totals = picking(labels);
    el(root, "[data-totals]").replaceChildren(
      ...totals.map(([sku, qty]) => {
        const row = document.createElement("li");
        const name = document.createElement("span");
        name.textContent = sku;
        const units = document.createElement("b");
        units.textContent = String(qty);
        row.append(name, units);
        return row;
      }),
    );
    el(root, "[data-pick]").hidden = !totals.length;
    const notes = [];
    if (unread) notes.push(`The SKU could not be read on ${unread === count ? "any label" : `${unread} of them`}${unread === count ? "" : ", so those come last when you sort"}.`);
    if (whole) notes.push(`${whole === count ? "No invoice was" : `${whole} had no invoice`} ${whole === count ? "found" : "part"}, so ${whole === 1 ? "that page is" : "those pages are"} kept whole.`);
    if (onlyInvoice) notes.push(`${onlyInvoice} ${onlyInvoice === 1 ? "page holds" : "pages hold"} only an invoice and ${onlyInvoice === 1 ? "was" : "were"} left out.`);
    say(root, notes.join(" "));
  }

  async function show() {
    const mine = ++drawing;
    const label = labels[0];
    const box = boxOf(label);
    const scale = 2;
    const page = await opened[label.file].pdf.getPage(label.page);
    const { canvas } = canvasOf((box.right - box.left) * scale, (box.bottom - box.top) * scale);
    await page.render({ canvas, viewport: page.getViewport({ scale, offsetX: -box.left * scale, offsetY: -box.top * scale }) }).promise;
    if (mine !== drawing) return;
    preview.width = canvas.width;
    preview.height = canvas.height;
    preview.getContext("2d")!.drawImage(canvas, 0, 0);
  }
  lower.addEventListener("input", () => labels.length && show().catch(console.error));

  go.addEventListener("click", () =>
    run(root, go, async () => {
      await working(root, "Creating your PDF…");
      const sources = await Promise.all(opened.map(async ({ file }) => PDFDocument.load(await file.arrayBuffer(), { updateMetadata: false })));
      const out = await PDFDocument.create();
      const ordered = sortOrders(labels, sort.value as "file");
      const plan = SHEETS[paper.value as keyof typeof SHEETS];
      let sheet: ReturnType<typeof out.addPage> | undefined;
      for (const [i, label] of ordered.entries()) {
        const source = sources[label.file].getPage(label.page - 1);
        const area = source.getCropBox();
        const box = boxOf(label);
        const [width, height] = [box.right - box.left, box.bottom - box.top];
        const art = await out.embedPage(source, {
          left: area.x + box.left,
          right: area.x + box.right,
          top: area.y + area.height - box.top,
          bottom: area.y + area.height - box.bottom,
        });
        if (!plan) {
          out.addPage([width, height]).drawPage(art, { x: 0, y: 0, width, height });
          continue;
        }
        const per = plan.across * plan.down;
        if (i % per === 0) sheet = out.addPage([...plan.page]);
        const [cellW, cellH] = [plan.page[0] / plan.across, plan.page[1] / plan.down];
        const [roomW, roomH] = [cellW - plan.edge * 2, cellH - plan.edge * 2];
        const upright = Math.min(roomW / width, roomH / height);
        const turned = Math.min(roomW / height, roomH / width);
        const turn = turned > upright * 1.1;
        const scale = turn ? turned : upright;
        const [w, h] = [width * scale, height * scale];
        const [boxW, boxH] = turn ? [h, w] : [w, h];
        const x = (i % plan.across) * cellW + (cellW - boxW) / 2;
        const y = plan.page[1] - (Math.floor((i % per) / plan.across) + 1) * cellH + (cellH - boxH) / 2;
        sheet!.drawPage(art, { x: turn ? x + boxW : x, y, width: w, height: h, rotate: degrees(turn ? 90 : 0) });
      }
      download(await pdfBlob(out), "labels.pdf");
      say(root, `Done. ${ordered.length} ${ordered.length === 1 ? "label" : "labels"} on ${out.getPageCount()} ${out.getPageCount() === 1 ? "page" : "pages"}. Print one and scan its barcode before you print them all.`);
    }),
  );
}
