import { bestQuality, canvasOf, decode, finishJpeg, flat, whiten } from "./image";
import { baseName, download, el, onFiles, run, say, size, UserError } from "./ui";

export function mountResize(root: HTMLElement) {
  const isPhoto = root.dataset.kind === "photo";
  const view = el<HTMLCanvasElement>(root, "[data-view]");
  const zoom = el<HTMLInputElement>(root, "[data-zoom]");
  const preset = el<HTMLSelectElement>(root, "[data-preset]");
  const whitenBox = root.querySelector<HTMLInputElement>("[data-whiten]");
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const field = (name: string) => el<HTMLInputElement>(root, `[data-${name}]`);
  const fields = ["width", "height", "min", "max"].map(field);

  let name = "";
  let original: HTMLCanvasElement | null = null;
  let picture: HTMLCanvasElement | null = null;
  // Centre of the crop, as a fraction of the picture.
  let cx = 0.5;
  let cy = 0.5;

  const frame = () => ({
    w: Math.min(4000, Math.max(16, Math.round(Number(field("width").value)) || 16)),
    h: Math.min(4000, Math.max(16, Math.round(Number(field("height").value)) || 16)),
  });

  /** Slider position to picture scale: 0 shows the whole picture, 1 is four times the filled frame. */
  function scaleFor(w: number, h: number) {
    const whole = Math.min(w / picture!.width, h / picture!.height);
    const most = Math.max(w / picture!.width, h / picture!.height) * 4;
    return whole * (most / whole) ** Number(zoom.value);
  }

  function fillFrame() {
    const { w, h } = frame();
    const a = w / picture!.width;
    const b = h / picture!.height;
    const whole = Math.min(a, b);
    const fill = Math.max(a, b);
    zoom.value = String(isPhoto ? Math.ceil((Math.log(fill / whole) / Math.log((fill * 4) / whole)) * 200) / 200 : 0);
    [cx, cy] = [0.5, 0.5];
  }

  function paint(target: HTMLCanvasElement, w: number, h: number) {
    target.width = w;
    target.height = h;
    const ctx = target.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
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
      say(root, "Opening…");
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

  whitenBox?.addEventListener("change", () => {
    if (!original) return;
    picture = whitenBox.checked ? whiten(original) : original;
    show();
  });
  zoom.addEventListener("input", show);
  preset.addEventListener("change", () => {
    if (!preset.value) return field("width").select();
    preset.value.split(",").forEach((v, i) => (fields[i].value = v));
    if (picture) fillFrame();
    show();
  });
  fields.forEach((f) =>
    f.addEventListener("input", () => {
      preset.value = "";
      show();
    }),
  );

  const nudge = (dx: number, dy: number) => {
    if (!picture) return;
    const s = scaleFor(view.width, view.height);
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

  go.addEventListener("click", () =>
    run(root, go, async () => {
      const { w, h } = frame();
      const min = Number(field("min").value) || 0;
      const max = Number(field("max").value) || 0;
      if (max < 3) throw new UserError("Enter a maximum of 3 KB or more.");
      if (min >= max) throw new UserError("The minimum KB must be lower than the maximum.");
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
