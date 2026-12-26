import type { PDFDocumentProxy, PageViewport } from "pdfjs-dist";
import { canvasOf, decode, flat, toBlob, trim, whiten } from "./image";
import { baseName, download, el, onFiles, run, say, size, UserError } from "./ui";

type Placed = { page: number; png: Blob; url: string; ratio: number; x: number; y: number; w: number };

export function mountSign(root: HTMLElement) {
  const sheet = el(root, "[data-sheet]");
  const pageCanvas = el<HTMLCanvasElement>(root, "[data-page]");
  const pad = el<HTMLCanvasElement>(root, "[data-pad]");
  const ink = pad.getContext("2d")!;
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const add = el<HTMLButtonElement>(root, "[data-add]");
  const prev = el<HTMLButtonElement>(root, "[data-prev]");
  const next = el<HTMLButtonElement>(root, "[data-next]");

  let file: File;
  let pdf: PDFDocumentProxy | null = null;
  let current = 1;
  let view: PageViewport;
  let placed: Placed[] = [];
  let rendering = 0;

  // ---- Making the signature
  const how = () => el<HTMLInputElement>(root, "input[name=how]:checked").value;
  root
    .querySelectorAll("input[name=how]")
    .forEach((r) =>
      r.addEventListener("change", () => root.querySelectorAll<HTMLElement>("[data-how]").forEach((p) => (p.hidden = p.dataset.how !== how()))),
    );

  ink.lineWidth = 6;
  ink.lineCap = ink.lineJoin = "round";
  ink.strokeStyle = ink.fillStyle = "#10204d";
  let last: [number, number] | null = null;
  const spot = (e: PointerEvent): [number, number] => {
    const box = pad.getBoundingClientRect();
    return [((e.clientX - box.left) * pad.width) / box.width, ((e.clientY - box.top) * pad.height) / box.height];
  };
  pad.addEventListener("pointerdown", (e) => {
    pad.setPointerCapture(e.pointerId);
    last = spot(e);
    ink.beginPath();
    ink.arc(...last, 3, 0, Math.PI * 2);
    ink.fill();
  });
  pad.addEventListener("pointermove", (e) => {
    if (!last) return;
    for (const step of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const to = spot(step);
      ink.beginPath();
      ink.moveTo(...last);
      ink.lineTo(...to);
      ink.stroke();
      last = to;
    }
  });
  for (const end of ["pointerup", "pointercancel"]) pad.addEventListener(end, () => (last = null));
  el(root, "[data-clear]").addEventListener("click", () => ink.clearRect(0, 0, pad.width, pad.height));

  async function signature() {
    let art: HTMLCanvasElement | null;
    if (how() === "draw") {
      art = trim(pad);
      if (!art) throw new UserError("Draw your signature in the box first.");
    } else if (how() === "type") {
      const name = el<HTMLInputElement>(root, "[data-name]").value.trim();
      if (!name) throw new UserError("Type your name first.");
      const font = "600 160px Caveat";
      await document.fonts.load(font, name);
      const probe = canvasOf(1, 1).ctx;
      probe.font = font;
      const { canvas, ctx } = canvasOf(probe.measureText(name).width + 120, 320);
      ctx.font = font;
      ctx.fillStyle = "#10204d";
      ctx.fillText(name, 60, 200);
      art = trim(canvas);
    } else {
      const photo = el<HTMLInputElement>(root, "[data-photo]").files?.[0];
      if (!photo) throw new UserError("Choose a photo of your signature first.");
      const image = await decode(photo);
      art = trim(whiten(flat(image, Math.min(1, 1200 / Math.max(image.width, image.height))), true));
      image.close();
    }
    if (!art) throw new UserError("No signature was found. Try a darker pen on plain white paper.");
    return { png: await toBlob(art, "image/png"), ratio: art.height / art.width };
  }

  // ---- Showing the page
  async function showPage() {
    if (!pdf) return;
    const mine = ++rendering;
    el(root, "[data-where]").textContent = `Page ${current} of ${pdf.numPages}`;
    prev.disabled = current === 1;
    next.disabled = current === pdf.numPages;
    const page = await pdf.getPage(current);
    const plain = page.getViewport({ scale: 1 });
    const sharp = page.getViewport({ scale: Math.min(4, 1400 / Math.max(plain.width, 1)) });
    const { canvas } = canvasOf(sharp.width, sharp.height);
    await page.render({ canvas, viewport: sharp }).promise;
    if (mine !== rendering) return;
    view = plain;
    pageCanvas.width = canvas.width;
    pageCanvas.height = canvas.height;
    pageCanvas.getContext("2d")!.drawImage(canvas, 0, 0);
    pageCanvas.dataset.shown = String(current);
    drawPlaced();
  }

  /** Positions are fractions of the page width (x, w) and height (y). */
  function keepInside(p: Placed) {
    const tall = p.ratio * (view.width / view.height);
    p.w = Math.max(0.04, Math.min(p.w, 1, 1 / tall));
    p.x = Math.min(1 - p.w, Math.max(0, p.x));
    p.y = Math.min(1 - p.w * tall, Math.max(0, p.y));
  }

  function drawPlaced() {
    sheet.querySelectorAll(".placed").forEach((n) => n.remove());
    go.disabled = !placed.length;
    for (const p of placed.filter((q) => q.page === current)) {
      const box = document.createElement("div");
      box.className = "placed";
      box.tabIndex = 0;
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", "Signature. Arrow keys move it, plus and minus resize it, Delete removes it.");
      const img = document.createElement("img");
      img.src = p.url;
      img.alt = "";
      img.draggable = false;
      const grip = document.createElement("span");
      grip.className = "grip";
      const remove = document.createElement("button");
      remove.type = "button";
      remove.textContent = "✕";
      remove.setAttribute("aria-label", "Remove signature");
      box.append(img, grip, remove);
      const place = () => {
        keepInside(p);
        box.style.left = `${p.x * 100}%`;
        box.style.top = `${p.y * 100}%`;
        box.style.width = `${p.w * 100}%`;
      };
      const drop = () => {
        placed = placed.filter((q) => q !== p);
        if (!placed.some((q) => q.url === p.url)) URL.revokeObjectURL(p.url);
        drawPlaced();
      };
      remove.addEventListener("click", drop);
      let drag: { x: number; y: number; from: Placed; resize: boolean } | null = null;
      box.addEventListener("pointerdown", (e) => {
        if (e.target === remove) return;
        box.setPointerCapture(e.pointerId);
        drag = { x: e.clientX, y: e.clientY, from: { ...p }, resize: e.target === grip };
      });
      box.addEventListener("pointermove", (e) => {
        if (!drag) return;
        const dx = (e.clientX - drag.x) / sheet.clientWidth;
        const dy = (e.clientY - drag.y) / sheet.clientHeight;
        if (drag.resize) p.w = Math.min(drag.from.w + dx, 1 - p.x);
        else [p.x, p.y] = [drag.from.x + dx, drag.from.y + dy];
        place();
      });
      for (const end of ["pointerup", "pointercancel"]) box.addEventListener(end, () => (drag = null));
      box.addEventListener("keydown", (e) => {
        if (e.target !== box) return;
        if (e.key === "ArrowLeft") p.x -= 0.01;
        else if (e.key === "ArrowRight") p.x += 0.01;
        else if (e.key === "ArrowUp") p.y -= 0.01;
        else if (e.key === "ArrowDown") p.y += 0.01;
        else if (e.key === "+" || e.key === "=") p.w += 0.02;
        else if (e.key === "-") p.w -= 0.02;
        else if (e.key === "Delete" || e.key === "Backspace") return drop();
        else return;
        e.preventDefault();
        place();
      });
      place();
      sheet.append(box);
    }
  }

  onFiles(root, ([picked]) =>
    run(root, null, async () => {
      say(root, "Opening…");
      // Check first that the file can be saved again, so nobody signs a PDF we can't write.
      const { openPdf } = await import("./pdf");
      await openPdf(picked);
      const pdfjs = await import("pdfjs-dist/legacy/build/pdf.mjs");
      pdfjs.GlobalWorkerOptions.workerSrc = `/pdfjs/pdf.worker.min.mjs?v=${pdfjs.version}`;
      const opened = await pdfjs.getDocument({
        data: await picked.arrayBuffer(),
        cMapUrl: "/pdfjs/cmaps/",
        standardFontDataUrl: "/pdfjs/standard_fonts/",
        wasmUrl: "/pdfjs/wasm/",
        // The site's security policy allows no WebAssembly; pdf.js has a plain script for each decoder.
        useWasm: false,
      }).promise;
      pdf?.loadingTask.destroy();
      placed.forEach((p) => URL.revokeObjectURL(p.url));
      [pdf, file, placed, current] = [opened, picked, [], 1];
      el(root, "[data-work]").hidden = false;
      await showPage();
      say(root, "");
    }),
  );

  const turn = (by: number) => {
    if (!pdf || current + by < 1 || current + by > pdf.numPages) return;
    current += by;
    run(root, null, showPage);
  };
  prev.addEventListener("click", () => turn(-1));
  next.addEventListener("click", () => turn(1));

  add.addEventListener("click", () =>
    run(root, add, async () => {
      const { png, ratio } = await signature();
      const w = Math.min(0.3, 0.12 / (ratio * (view.width / view.height)));
      placed.push({ page: current, png, url: URL.createObjectURL(png), ratio, x: 0.6, y: 0.75, w });
      drawPlaced();
      sheet.querySelector<HTMLElement>(".placed:last-child")?.focus({ preventScroll: true });
      if (sheet.getBoundingClientRect().bottom > innerHeight) sheet.scrollIntoView({ block: "end", behavior: "smooth" });
      say(root, "Drag the signature into place. Pull its corner to resize it.");
    }),
  );

  go.addEventListener("click", () =>
    run(root, go, async () => {
      say(root, "Saving…");
      const { pdfBlob, stamp } = await import("./pdf");
      const stamps = [];
      for (const p of placed) {
        const v = (await pdf!.getPage(p.page)).getViewport({ scale: 1 });
        const bottom = p.y * v.height + p.w * v.width * p.ratio;
        stamps.push({
          page: p.page - 1,
          png: p.png,
          ratio: p.ratio,
          left: v.convertToPdfPoint(p.x * v.width, bottom) as [number, number],
          right: v.convertToPdfPoint((p.x + p.w) * v.width, bottom) as [number, number],
        });
      }
      const blob = await pdfBlob(await stamp(file, stamps));
      download(blob, `${baseName(file.name)}-signed.pdf`);
      say(root, `Signed PDF saved: ${size(blob.size)}.`);
    }),
  );
}
