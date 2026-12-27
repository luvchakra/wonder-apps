import { SIDE, subjectBox, toInput, toMask, type Box } from "./cutout-mask";
import { canvasOf, decode, flat, toBlob } from "./image";
import { baseName, download, el, onFiles, run, say, size, UserError } from "./ui";

// The photo, its mask and the result are all held at full size, so this is lower than for the other tools.
const MAX_PIXELS = 12_000_000;
const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 };
const FAILED = "The background remover could not load. Check your connection and try again. Very old browsers can’t run it.";

type Reply = { ready?: true; output?: Float32Array; failed?: string };
type Stroke = { keep: boolean; width: number; points: [number, number][] };

let helper: { worker: Worker; ready: Promise<void> } | null = null;

/** Starts the model once and keeps it for the next picture. */
function start() {
  if (helper) return helper;
  const worker = new Worker("/cutout/worker.mjs", { type: "module" });
  const ready = new Promise<void>((resolve, reject) => {
    const fail = () => {
      worker.terminate();
      helper = null;
      reject(new UserError(FAILED));
    };
    worker.addEventListener("error", fail);
    worker.addEventListener("message", ({ data }: MessageEvent<Reply>) => (data.ready ? resolve() : data.failed && fail()));
  });
  return (helper = { worker, ready });
}

/** Asks the model which part of the box is the subject. */
async function look(photo: HTMLCanvasElement, box: Box) {
  const { worker, ready } = start();
  await ready;
  const cut = canvasOf(photo.width * box.w, photo.height * box.h);
  cut.ctx.drawImage(photo, -photo.width * box.x, -photo.height * box.y);
  // flat() reduces in steps, so thin parts survive, and puts see-through pictures on white.
  const small = canvasOf(SIDE, SIDE);
  small.ctx.drawImage(flat(cut.canvas, Math.min(1, SIDE / Math.min(cut.canvas.width, cut.canvas.height))), 0, 0, SIDE, SIDE);
  const input = toInput(small.ctx.getImageData(0, 0, SIDE, SIDE).data);
  const output = await new Promise<Float32Array>((resolve, reject) => {
    const done = ({ data }: MessageEvent<Reply>) => {
      worker.removeEventListener("message", done);
      if (data.output) resolve(data.output);
      else reject(new UserError("Your device ran out of memory for this picture. Close other tabs and try again."));
    };
    worker.addEventListener("message", done);
    worker.postMessage({ input, side: SIDE }, [input.buffer]);
  });
  return toMask(output);
}

/** The subject as a small see-through picture, and the part of the photo it covers. */
async function findSubject(photo: HTMLCanvasElement) {
  let box = WHOLE;
  let mask = await look(photo, box);
  const closer = mask && subjectBox(mask);
  // A second look at just the subject gives a much finer edge when it is small in the picture.
  const second = closer && (await look(photo, closer));
  if (closer && second) [box, mask] = [closer, second];
  if (!mask) return null;
  const { canvas, ctx } = canvasOf(SIDE, SIDE);
  const pixels = ctx.createImageData(SIDE, SIDE);
  mask.forEach((v, p) => (pixels.data[p * 4 + 3] = v));
  ctx.putImageData(pixels, 0, 0);
  return { canvas, box };
}

export function mountCutout(root: HTMLElement) {
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const view = el<HTMLCanvasElement>(root, "[data-result]");
  const backdrop = el<HTMLSelectElement>(root, "[data-backdrop]");
  const colour = el<HTMLInputElement>(root, "[data-colour]");
  const brush = el<HTMLSelectElement>(root, "[data-brush]");
  const width = el<HTMLSelectElement>(root, "[data-width]");
  const undo = el<HTMLButtonElement>(root, "[data-undo]");
  const strokes: Stroke[] = [];
  let source: { file: File; photo: HTMLCanvasElement; mask: CanvasRenderingContext2D; subject: Awaited<ReturnType<typeof findSubject>> } | null = null;
  let turn = 0;

  const show = () => {
    if (!source) return;
    const { photo, mask } = source;
    const ctx = view.getContext("2d")!;
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(photo, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask.canvas, 0, 0);
    if (backdrop.value !== "clear") {
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = backdrop.value === "white" ? "#fff" : colour.value;
      ctx.fillRect(0, 0, view.width, view.height);
    }
  };

  const paint = (stroke: Stroke, from = 0) => {
    const ctx = source!.mask;
    ctx.globalCompositeOperation = stroke.keep ? "source-over" : "destination-out";
    ctx.lineWidth = stroke.width;
    ctx.lineCap = ctx.lineJoin = "round";
    ctx.beginPath();
    stroke.points.slice(from).forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
    // A tap: browsers skip a line of no length, so give it a hair's breadth.
    if (stroke.points.length - from === 1) ctx.lineTo(stroke.points[from][0] + 0.1, stroke.points[from][1]);
    ctx.stroke();
  };

  const redraw = () => {
    if (!source) return;
    const { mask, subject } = source;
    const { width: w, height: h } = mask.canvas;
    mask.clearRect(0, 0, w, h);
    mask.globalCompositeOperation = "source-over";
    if (subject) mask.drawImage(subject.canvas, subject.box.x * w, subject.box.y * h, subject.box.w * w, subject.box.h * h);
    strokes.forEach((stroke) => paint(stroke));
    undo.disabled = !strokes.length;
    show();
  };

  onFiles(root, ([file]) => {
    const mine = ++turn;
    void run(root, go, async () => {
      say(root, "Opening the picture…");
      const image = await decode(file);
      const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (image.width * image.height)));
      const { canvas: photo, ctx } = canvasOf(image.width * scale, image.height * scale);
      ctx.drawImage(image, 0, 0, photo.width, photo.height);
      image.close();
      say(root, "Finding the subject… The first picture takes longer, because the tool loads about 9 MB.");
      const subject = await findSubject(photo);
      // Another picture was chosen while this one was being worked on.
      if (mine !== turn) return;
      strokes.length = 0;
      source = { file, photo, mask: canvasOf(photo.width, photo.height).ctx, subject };
      view.width = photo.width;
      view.height = photo.height;
      el(root, "[data-work]").hidden = false;
      redraw();
      say(
        root,
        subject
          ? `Done, ${photo.width} × ${photo.height} pixels. If a part is missing or left over, fix it with the brush.`
          : "Nothing stands out in this picture. Choose Bring back and paint over what you want to keep.",
      );
    });
  });

  const options = () => {
    colour.parentElement!.hidden = backdrop.value !== "colour";
    view.classList.toggle("painting", brush.value !== "off");
    width.parentElement!.hidden = undo.hidden = brush.value === "off";
    go.textContent = backdrop.value === "clear" ? "Download PNG" : "Download JPG";
  };
  options();
  brush.addEventListener("change", options);
  backdrop.addEventListener("change", () => (options(), show()));
  colour.addEventListener("input", show);
  undo.addEventListener("click", () => (strokes.pop(), redraw()));

  let stroke: Stroke | null = null;
  let queued = false;
  const point = (e: PointerEvent): [number, number] => {
    const box = view.getBoundingClientRect();
    // The border is part of the box but not of the picture.
    return [((e.clientX - box.left - view.clientLeft) / view.clientWidth) * view.width, ((e.clientY - box.top - view.clientTop) / view.clientHeight) * view.height];
  };
  view.addEventListener("pointerdown", (e) => {
    if (brush.value === "off" || !e.isPrimary || !source) return;
    view.setPointerCapture(e.pointerId);
    // The brush is measured on the screen, so it feels the same on any picture.
    stroke = { keep: brush.value === "keep", width: (Number(width.value) / view.clientWidth) * view.width, points: [point(e)] };
    strokes.push(stroke);
    undo.disabled = false;
    paint(stroke);
    show();
  });
  view.addEventListener("pointermove", (e) => {
    if (!stroke || !e.isPrimary) return;
    stroke.points.push(point(e));
    paint(stroke, stroke.points.length - 2);
    if (queued) return;
    queued = true;
    requestAnimationFrame(() => {
      queued = false;
      show();
    });
  });
  for (const end of ["pointerup", "pointercancel"] as const) view.addEventListener(end, () => (stroke = null));

  go.addEventListener("click", () =>
    run(root, go, async () => {
      if (!source) return;
      show();
      const clear = backdrop.value === "clear";
      const blob = await toBlob(view, clear ? "image/png" : "image/jpeg", 0.95);
      download(blob, `${baseName(source.file.name)}-no-background.${clear ? "png" : "jpg"}`);
      say(root, `Saved, ${size(blob.size)}.`);
    }),
  );
}
