import { canvasOf, decode, flat, toBlob, trim, whiten } from "./image";
import { openForView, PageViewer } from "./pdf-view";
import { baseName, download, el, onFiles, run, say, size, UserError, working } from "./ui";

type Placed = { page: number; png: Blob; url: string; ratio: number; x: number; y: number; w: number };

export function mountSign(root: HTMLElement) {
  const sheet = el(root, "[data-sheet]");
  const pad = el<HTMLCanvasElement>(root, "[data-pad]");
  const ink = pad.getContext("2d")!;
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const add = el<HTMLButtonElement>(root, "[data-add]");
  const viewer = new PageViewer(root, () => drawPlaced());

  let file: File;
  let placed: Placed[] = [];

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
  /** Positions are fractions of the page width (x, w) and height (y). */
  function keepInside(p: Placed) {
    const tall = p.ratio * (viewer.view.width / viewer.view.height);
    p.w = Math.max(0.04, Math.min(p.w, 1, 1 / tall));
    p.x = Math.min(1 - p.w, Math.max(0, p.x));
    p.y = Math.min(1 - p.w * tall, Math.max(0, p.y));
  }

  function drawPlaced() {
    sheet.querySelectorAll(".placed").forEach((n) => n.remove());
    go.disabled = !placed.length;
    for (const p of placed.filter((q) => q.page === viewer.current)) {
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
      await working(root, "Opening…");
      // Check first that the file can be saved again, so nobody signs a PDF we can't write.
      const { openPdf } = await import("./pdf");
      await openPdf(picked);
      const opened = await openForView(picked);
      placed.forEach((p) => URL.revokeObjectURL(p.url));
      [file, placed] = [picked, []];
      el(root, "[data-work]").hidden = false;
      await viewer.open(opened);
      say(root, "");
      // Nothing to save until a signature is placed.
      go.disabled = !placed.length;
    }),
  );

  add.addEventListener("click", () =>
    run(root, add, async () => {
      const { png, ratio } = await signature();
      const w = Math.min(0.3, 0.12 / (ratio * (viewer.view.width / viewer.view.height)));
      placed.push({ page: viewer.current, png, url: URL.createObjectURL(png), ratio, x: 0.6, y: 0.75, w });
      drawPlaced();
      sheet.querySelector<HTMLElement>(".placed:last-child")?.focus({ preventScroll: true });
      if (sheet.getBoundingClientRect().bottom > innerHeight) sheet.scrollIntoView({ block: "end", behavior: "smooth" });
      say(root, "Drag the signature into place. Pull its corner to resize it.");
    }),
  );

  go.addEventListener("click", () =>
    run(root, go, async () => {
      await working(root, "Saving your PDF…");
      const { pdfBlob, stamp } = await import("./pdf");
      const stamps = [];
      for (const p of placed) {
        const v = (await viewer.pdf!.getPage(p.page)).getViewport({ scale: 1 });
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
