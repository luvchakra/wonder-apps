import { bestQuality, canvasOf, decode, finishJpeg, flat, toBlob, whiten } from "./image";
import { PAPERS, layOut, type Paper } from "./sheet";
import { baseName, download, el, onFiles, run, say, size, UserError, working } from "./ui";

/** Share of the picture's height given to the name and date. */
const STRIP = 0.2;

function nameStrip(ctx: CanvasRenderingContext2D, w: number, top: number, height: number, name: string, date: string) {
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, top, w, height);
  // A date field gives 2026-12-27; forms in India print 27-12-2026.
  const lines = [name, date.split("-").reverse().join("-")].filter(Boolean);
  ctx.fillStyle = "#000";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  const row = height / Math.max(2, lines.length);
  lines.forEach((line, i) => {
    let px = row * 0.8;
    const font = () => (ctx.font = `600 ${px}px Arial, "Noto Sans", sans-serif`);
    font();
    const wide = ctx.measureText(line).width;
    if (wide > w * 0.94) px *= (w * 0.94) / wide;
    font();
    ctx.fillText(line, w / 2, top + (lines.length === 1 ? height / 2 : row * (i + 0.5)));
  });
}

export function mountResize(root: HTMLElement) {
  const kind = root.dataset.kind as "photo" | "signature" | "sheet" | "named" | "exam";
  const view = el<HTMLCanvasElement>(root, "[data-view]");
  const zoom = el<HTMLInputElement>(root, "[data-zoom]");
  const preset = el<HTMLSelectElement>(root, "[data-preset]");
  /** Ink on paper starts whole, so nothing is cut off; a photo starts filling the frame. */
  const isInk = () => kind === "signature" || preset.selectedOptions[0]?.hasAttribute("data-ink");
  const whitenBox = root.querySelector<HTMLInputElement>("[data-whiten]");
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const field = (name: string) => el<HTMLInputElement>(root, `[data-${name}]`);
  const fields = (kind === "sheet" ? ["width", "height"] : ["width", "height", "min", "max"]).map(field);
  // A print sheet is measured in millimetres at 300 dots per inch.
  const unit = kind === "sheet" ? 300 / 25.4 : 1;

  let name = "";
  let original: HTMLCanvasElement | null = null;
  let picture: HTMLCanvasElement | null = null;
  // Centre of the crop, as a fraction of the picture.
  let cx = 0.5;
  let cy = 0.5;

  const frame = () => ({
    w: Math.min(4000, Math.max(16, Math.round(Number(field("width").value) * unit) || 16)),
    h: Math.min(4000, Math.max(16, Math.round(Number(field("height").value) * unit) || 16)),
  });

  /** The preview follows any number being typed; a saved file needs a real one. */
  function checkSize() {
    const [least, most, name] = kind === "sheet" ? [10, 300, "mm"] : [16, 4000, "pixels"];
    for (const side of ["width", "height"]) {
      const value = Number(field(side).value);
      if (!(value >= least && value <= most)) throw new UserError(`Enter a ${side} from ${least} to ${most.toLocaleString("en")} ${name}.`);
    }
  }

  /** Height left for the picture once the name strip is taken off. */
  const room = (h: number) => (kind === "named" ? h - Math.round(h * STRIP) : h);

  /** Slider position to picture scale: 0 shows the whole picture, 1 is four times the filled frame. */
  function scaleFor(w: number, h: number) {
    const whole = Math.min(w / picture!.width, h / picture!.height);
    const most = Math.max(w / picture!.width, h / picture!.height) * 4;
    return whole * (most / whole) ** Number(zoom.value);
  }

  function fillFrame() {
    const { w, h: full } = frame();
    const h = room(full);
    const a = w / picture!.width;
    const b = h / picture!.height;
    const whole = Math.min(a, b);
    const fill = Math.max(a, b);
    zoom.value = String(!isInk() ? Math.ceil((Math.log(fill / whole) / Math.log((fill * 4) / whole)) * 200) / 200 : 0);
    [cx, cy] = [0.5, 0.5];
  }

  function paint(target: HTMLCanvasElement, w: number, full: number) {
    target.width = w;
    target.height = full;
    const h = room(full);
    const ctx = target.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, full);
    const s = scaleFor(w, h);
    // Keep the picture covering the frame where it is large enough, and centred where it isn't.
    const hold = (c: number, side: number, full: number) => {
      const half = side / 2 / (full * s);
      return half >= 0.5 ? 0.5 : Math.min(1 - half, Math.max(half, c));
    };
    cx = hold(cx, w, picture!.width);
    cy = hold(cy, h, picture!.height);
    const source = s < 0.5 ? flat(picture!, s) : picture!;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, w / 2 - cx * picture!.width * s, h / 2 - cy * picture!.height * s, picture!.width * s, picture!.height * s);
    if (kind === "named") nameStrip(ctx, w, h, full - h, field("name").value.trim(), field("date").value);
  }

  let queued = false;
  function show() {
    if (!picture || queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      const { w, h } = frame();
      const k = 640 / Math.max(w, h);
      paint(view, Math.max(1, Math.round(w * k)), Math.max(1, Math.round(h * k)));
    });
  }

  onFiles(root, ([file]) =>
    run(root, null, async () => {
      await working(root, "Opening the picture…");
      const image = await decode(file);
      // 2,400 pixels is plenty for forms and keeps dragging smooth.
      original = flat(image, Math.min(1, 2400 / Math.max(image.width, image.height)));
      image.close();
      picture = whitenBox?.checked ? whiten(original) : original;
      name = baseName(file.name);
      el(root, "[data-stage]").hidden = false;
      go.disabled = false;
      fillFrame();
      show();
      say(root, "Drag the picture to position it.");
    }),
  );

  function clean() {
    if (!original) return;
    picture = whitenBox?.checked ? whiten(original) : original;
    show();
  }
  whitenBox?.addEventListener("change", clean);
  zoom.addEventListener("input", show);
  preset.addEventListener("change", () => {
    if (!preset.value) return field("width").select();
    preset.value.split(",").forEach((v, i) => (fields[i].value = v));
    if (kind === "exam" && whitenBox) {
      whitenBox.checked = isInk();
      clean();
      if (picture) say(root, `Set for ${preset.selectedOptions[0].text}. Choose that picture above if this isn’t it.`);
    }
    if (picture) fillFrame();
    show();
  });
  fields.forEach((f) =>
    f.addEventListener("input", () => {
      preset.value = "";
      show();
    }),
  );

  if (kind === "named") for (const f of ["name", "date"]) field(f).addEventListener("input", show);

  const nudge = (dx: number, dy: number) => {
    if (!picture) return;
    const s = scaleFor(view.width, room(view.height));
    cx -= dx / (picture.width * s);
    cy -= dy / (picture.height * s);
    show();
  };
  view.addEventListener("pointerdown", (e) => view.setPointerCapture(e.pointerId));
  view.addEventListener("pointermove", (e) => {
    if (!view.hasPointerCapture(e.pointerId)) return;
    const k = view.width / view.clientWidth;
    nudge(e.movementX * k, e.movementY * k);
  });
  view.addEventListener("keydown", (e) => {
    const step = { ArrowLeft: [-10, 0], ArrowRight: [10, 0], ArrowUp: [0, -10], ArrowDown: [0, 10] }[e.key];
    if (!step) return;
    e.preventDefault();
    nudge(step[0], step[1]);
  });

  async function saveSheet() {
    await working(root, "Making your photo sheet…");
    const { w, h } = frame();
    const { canvas } = canvasOf(w, h);
    paint(canvas, w, h);
    const paper = el<HTMLSelectElement>(root, "[data-paper]").value as Paper;
    const plan = layOut(PAPERS[paper], w / unit, h / unit);
    if (!plan.spots.length) throw new UserError("That photo is larger than the paper. Choose a smaller photo or larger paper.");
    const page = canvasOf(plan.width * unit, plan.height * unit);
    page.ctx.fillStyle = "#fff";
    page.ctx.fillRect(0, 0, page.canvas.width, page.canvas.height);
    page.ctx.strokeStyle = "#b5b5b5";
    for (const [x, y] of plan.spots) {
      page.ctx.drawImage(canvas, Math.round(x * unit), Math.round(y * unit));
      page.ctx.strokeRect(Math.round(x * unit) - 0.5, Math.round(y * unit) - 0.5, w + 1, h + 1);
    }
    const jpg = await finishJpeg(await toBlob(page.canvas, "image/jpeg", 0.95));
    const count = `${plan.spots.length} ${plan.spots.length === 1 ? "photo" : "photos"}`;
    if (el<HTMLSelectElement>(root, "[data-format]").value === "jpg") {
      download(jpg, `${name}-sheet.jpg`);
      return say(root, `JPG saved with ${count}. Ask the shop to print it at full size, without fitting or cropping.`);
    }
    const { pdfBlob, printPage } = await import("./pdf");
    download(await pdfBlob(await printPage(jpg, plan.width, plan.height)), `${name}-sheet.pdf`);
    say(root, `PDF saved with ${count}. Print it at 100% or “Actual size”, not “Fit to page”.`);
  }

  go.addEventListener("click", () =>
    run(root, go, async () => {
      checkSize();
      if (kind === "sheet") return saveSheet();
      if (kind === "named" && !field("name").value.trim()) throw new UserError("Type the name to print under the photo.");
      const { w, h } = frame();
      const min = Number(field("min").value) || 0;
      const max = Number(field("max").value) || 0;
      if (max < 3) throw new UserError("Enter a maximum of 3 KB or more.");
      if (min >= max) throw new UserError("The minimum KB must be lower than the maximum.");
      await working(root, "Making your JPG…");
      const { canvas } = canvasOf(w, h);
      paint(canvas, w, h);
      const best = await bestQuality(canvas, max * 1000, 0.2);
      if (!best) throw new UserError(`${w} × ${h} pixels can’t fit in ${max} KB. Raise the maximum or use a smaller width and height.`);
      // Some sites count 1 KB as 1,024 bytes, so clear the minimum by that measure when there is room.
      const blob = await finishJpeg(best, min ? Math.min(min * 1024 + 200, max * 1000) : 0);
      download(blob, `${name}-${w}x${h}.jpg`);
      say(root, `JPG saved: ${w} × ${h} pixels, ${size(blob.size)}.`);
    }),
  );
}
