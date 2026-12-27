import { cleanEdge, clearHaze, dropSpecks, fillFrom, keptTooMuch, MODELS, onlyBeside, sides, solidify, subjectBox, toInput, toMask, type Box, type Kind } from "./cutout-mask";
import { canvasOf, decode, flat, toBlob } from "./image";
import { baseName, download, el, onFiles, run, say, size, UserError } from "./ui";

// The photo, its mask and the result are all held at full size, so this is lower than for the other tools.
const MAX_PIXELS = 12_000_000;
/** The small copy that edge colours are worked out from. */
const SMALL = 1024;
const WHOLE: Box = { x: 0, y: 0, w: 1, h: 1 };
const FAILED = "The background remover could not load. Check your connection and try again. Very old browsers can’t run it.";

const WEAK = " Your device could not run the finer cut-out, so this is the simple one.";

type Reply = { progress?: number; output?: Float32Array; failed?: string };
type Stroke = { keep: boolean; width: number; points: [number, number][] };
type Look = { mask: Uint8ClampedArray; box: Box; side: number };

let worker: Worker | null = null;
let waiting: Promise<unknown> = Promise.resolve();
/** Ends the question being worked on. */
let stop: (reason: string) => void = () => {};
/** The fine model needs about a gigabyte while it works. Once a device has failed at it, don't try again. */
let fineWorks = ((navigator as { deviceMemory?: number }).deviceMemory ?? 8) > 2;

/** Asks a model which part of the box is the subject. One question at a time. */
function look(photo: HTMLCanvasElement, box: Box, kind: Kind, progress: (part: number) => void = () => {}): Promise<Look | null> {
  const job = async () => {
    const { side } = MODELS[kind];
    const cut = canvasOf(photo.width * box.w, photo.height * box.h);
    cut.ctx.drawImage(photo, -photo.width * box.x, -photo.height * box.y);
    // flat() reduces in steps, so thin parts survive, and puts see-through pictures on white.
    const small = canvasOf(side, side);
    small.ctx.drawImage(flat(cut.canvas, Math.min(1, side / Math.min(cut.canvas.width, cut.canvas.height))), 0, 0, side, side);
    const input = toInput(small.ctx.getImageData(0, 0, side, side).data, kind);
    const helper = (worker ??= new Worker("/cutout/worker.mjs", { type: "module" }));
    const output = await new Promise<Float32Array>((resolve, reject) => {
      const fail = (reason: string) => {
        helper.terminate();
        worker = null;
        stop = () => {};
        reject(new Error(reason));
      };
      stop = fail;
      helper.onerror = (e) => fail(e.message || "The worker could not start.");
      helper.onmessage = ({ data }: MessageEvent<Reply>) => {
        if (data.output) {
          stop = () => {};
          resolve(data.output);
        }
        else if (data.failed) fail(data.failed);
        else progress(data.progress ?? 0);
      };
      helper.postMessage({ kind, input, side }, [input.buffer]);
    });
    const mask = toMask(output, kind);
    return mask && { mask, box, side };
  };
  const mine = waiting.then(job);
  waiting = mine.catch(() => {});
  return mine;
}

/** The mask as a see-through picture. */
function drawn({ mask, side }: Pick<Look, "mask" | "side">) {
  const { canvas, ctx } = canvasOf(side, side);
  const pixels = ctx.createImageData(side, side);
  mask.forEach((v, p) => (pixels.data[p * 4 + 3] = v));
  ctx.putImageData(pixels, 0, 0);
  return canvas;
}

/** The mask of `from` where `box` is, at `side` by `side`. */
function inside(from: Look, box: Box, side: number) {
  const { ctx } = canvasOf(side, side);
  const [w, h] = [side / box.w, side / box.h];
  ctx.drawImage(drawn(from), (from.box.x - box.x) * w, (from.box.y - box.y) * h, from.box.w * w, from.box.h * h);
  const { data } = ctx.getImageData(0, 0, side, side);
  return Uint8ClampedArray.from({ length: side * side }, (_, p) => data[p * 4 + 3]);
}

/** A second look at just the subject gives a much finer edge when it is small in the picture. */
async function closer(photo: HTMLCanvasElement, first: Look | null, kind: Kind, most: number) {
  const box = first && subjectBox(first.mask, first.side, most);
  return (box && (await look(photo, box, kind))) || first;
}

const quick = async (photo: HTMLCanvasElement) => closer(photo, await look(photo, WHOLE, "quick"), "quick", 0.8);

const fine = async (photo: HTMLCanvasElement, progress: (part: number) => void) => closer(photo, await look(photo, WHOLE, "fine", progress), "fine", 0.4);

type Way = "auto" | "all" | "main";

/** The best of both answers. `less` says that something beside the main subject was left out. */
function combine(found: Look, hint: Look | null, way: Way): Look & { less: boolean } {
  const { box, side } = found;
  let { mask } = found;
  let less = false;
  if (hint) {
    const rough = inside(hint, box, side);
    const grounded = keptTooMuch(mask, rough);
    less = way === "main" || (way === "auto" && grounded);
    mask = fillFrom(mask, rough, side);
    if (less) mask = onlyBeside(mask, rough, side, grounded);
  }
  return { box, side, mask: dropSpecks(solidify(clearHaze(mask, side), side), side), less };
}

type Subject = { canvas: HTMLCanvasElement; box: Box; colours: HTMLCanvasElement[] };

/** The subject's mask, and what is needed to take the background's colour out of its edge. */
function prepare(photo: HTMLCanvasElement, found: Look): Subject {
  const canvas = drawn(found);
  const { box } = found;
  const fit = Math.min(1, SMALL / Math.max(photo.width, photo.height));
  const small = flat(photo, fit);
  const { width: w, height: h } = small;
  const { ctx } = canvasOf(w, h);
  ctx.drawImage(canvas, box.x * w, box.y * h, box.w * w, box.h * h);
  const shares = ctx.getImageData(0, 0, w, h).data;
  const mask = Uint8ClampedArray.from({ length: w * h }, (_, p) => shares[p * 4 + 3]);
  const { subject, background } = sides(small.getContext("2d")!.getImageData(0, 0, w, h).data, mask, w, h);
  const colours = [subject, background].map((pixels) => {
    const side = canvasOf(w, h);
    side.ctx.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, w, h), 0, 0);
    return side.canvas;
  });
  return { canvas, box, colours };
}

/** Puts the photo on `art` with the background's colour taken out of the subject's edge. */
function clean(photo: HTMLCanvasElement, art: CanvasRenderingContext2D, subject: Subject | null) {
  const { width: w, height: h } = photo;
  art.globalCompositeOperation = "copy";
  art.drawImage(photo, 0, 0);
  art.globalCompositeOperation = "source-over";
  if (!subject) return;
  const { canvas, box, colours } = subject;
  // A strip at a time, so a large photo doesn't need four more copies in memory.
  const TALL = 256;
  for (let top = Math.floor(box.y * h); top < (box.y + box.h) * h; top += TALL) {
    const tall = Math.min(TALL, h - top);
    const strip = (picture: HTMLCanvasElement, at: Box) => {
      const { ctx } = canvasOf(w, tall);
      ctx.drawImage(picture, at.x * w, at.y * h - top, at.w * w, at.h * h);
      return ctx.getImageData(0, 0, w, tall).data;
    };
    const pixels = art.getImageData(0, top, w, tall);
    cleanEdge(pixels.data, strip(canvas, box), strip(colours[0], WHOLE), strip(colours[1], WHOLE));
    art.putImageData(pixels, 0, top);
  }
}

export function mountCutout(root: HTMLElement) {
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const view = el<HTMLCanvasElement>(root, "[data-result]");
  const backdrop = el<HTMLSelectElement>(root, "[data-backdrop]");
  const colour = el<HTMLInputElement>(root, "[data-colour]");
  const brush = el<HTMLSelectElement>(root, "[data-brush]");
  const width = el<HTMLSelectElement>(root, "[data-width]");
  const undo = el<HTMLButtonElement>(root, "[data-undo]");
  const way = el<HTMLSelectElement>(root, "[data-way]");
  const strokes: Stroke[] = [];
  let source: { file: File; photo: HTMLCanvasElement; art: CanvasRenderingContext2D; mask: CanvasRenderingContext2D; subject: Subject | null; rough: Look | null; best: Look | null } | null = null;
  let turn = 0;
  let opening = 0;

  const show = () => {
    if (!source) return;
    const { art, mask } = source;
    const ctx = view.getContext("2d")!;
    ctx.globalCompositeOperation = "copy";
    ctx.drawImage(art.canvas, 0, 0);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(mask.canvas, 0, 0);
    if (backdrop.value !== "clear") {
      ctx.globalCompositeOperation = "destination-over";
      ctx.fillStyle = backdrop.value === "white" ? "#fff" : colour.value;
      ctx.fillRect(0, 0, view.width, view.height);
    }
  };

  const paint = (stroke: Stroke, from = 0) => {
    const { art, mask, photo } = source!;
    trail(mask, stroke, from, stroke.keep ? "source-over" : "destination-out", "#000");
    // What is brought back has the photo's own colours again.
    if (stroke.keep) trail(art, stroke, from, "source-over", art.createPattern(photo, "no-repeat")!);
  };
  const trail = (ctx: CanvasRenderingContext2D, stroke: Stroke, from: number, how: GlobalCompositeOperation, ink: string | CanvasPattern) => {
    ctx.globalCompositeOperation = how;
    ctx.strokeStyle = ink;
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
    const { photo, art, mask, subject } = source;
    clean(photo, art, subject);
    const { width: w, height: h } = mask.canvas;
    mask.clearRect(0, 0, w, h);
    mask.globalCompositeOperation = "source-over";
    if (subject) mask.drawImage(subject.canvas, subject.box.x * w, subject.box.y * h, subject.box.w * w, subject.box.h * h);
    strokes.forEach((stroke) => paint(stroke));
    undo.disabled = !strokes.length;
    show();
  };

  /** Shows what was found; brush strokes made meanwhile stay. */
  const apply = (found: Look | null) => {
    source!.subject = found && prepare(source!.photo, found);
    el(root, "[data-work]").hidden = false;
    redraw();
  };

  const finish = (done: boolean, note = "") =>
    say(
      root,
      done
        ? `Done, ${view.width} × ${view.height} pixels.${note || " If something is missing or left over, try the other choices under Cut-out, or fix it with the brush."}`
        : "Nothing stands out in this picture. Choose Bring back and paint over what you want to keep.",
    );

  /** Shows the finest answer there is, the way the visitor chose. */
  const settle = (note = "") => {
    const { rough, best } = source!;
    const made = best && combine(best, rough, way.value as Way);
    apply(made ?? rough);
    finish(Boolean(made ?? rough), note || (made?.less && way.value === "auto" ? " Only the main subject was kept. For everything in front, change Cut-out." : ""));
  };

  /** Finds the subject: first quickly, then finely where the device can. */
  const find = () => {
    const mine = ++turn;
    const still = () => mine === turn;
    stop("Another picture was chosen.");
    return run(root, go, async () => {
      const now = source!;
      say(root, "Finding the subject…");
      try {
        const rough = await quick(now.photo);
        if (!still()) return;
        now.rough = rough;
      } catch (error) {
        if (!still()) return;
        console.error(error);
        throw new UserError(FAILED);
      }
      if (!fineWorks) return settle(WEAK);
      if (now.rough) apply(now.rough);
      const loading = "This is a first version. Making the edges clean… The first picture takes longer, because the tool loads about 45 MB.";
      say(root, loading);
      // Lets the first version show before the heavy work starts.
      await new Promise((ready) => setTimeout(ready, 30));
      if (!still()) return;
      try {
        const best = await fine(now.photo, (part) => still() && say(root, part < 1 ? `${loading} ${Math.round(part * 100)}%` : "This is a first version. Making the edges clean… This can take up to a minute on a phone."));
        if (!still()) return;
        now.best = best;
        settle();
      } catch (error) {
        if (!still()) return;
        console.warn(error);
        // A file that didn't arrive, or not whole, can be tried again; a device without the memory can't.
        const lost = /fetch|network|part\d: \d|protobuf/i.test(String(error));
        if (!lost) fineWorks = false;
        settle(lost ? " The finer cut-out could not load, so this is the simple one. Check your connection and add the picture again." : WEAK);
      }
    }).finally(() => {
      // A job that was overtaken must not switch the button back on.
      if (!still()) go.disabled = true;
    });
  };

  onFiles(root, ([file]) => {
    const mine = ++opening;
    void run(root, null, async () => {
      say(root, "Opening the picture…");
      const image = await decode(file);
      const scale = Math.min(1, Math.sqrt(MAX_PIXELS / (image.width * image.height)));
      const { canvas: photo, ctx } = canvasOf(image.width * scale, image.height * scale);
      ctx.drawImage(image, 0, 0, photo.width, photo.height);
      image.close();
      // Another picture was chosen while this one was being opened.
      if (mine !== opening) return;
      strokes.length = 0;
      el(root, "[data-work]").hidden = true;
      source = { file, photo, art: canvasOf(photo.width, photo.height).ctx, mask: canvasOf(photo.width, photo.height).ctx, subject: null, rough: null, best: null };
      view.width = photo.width;
      view.height = photo.height;
      await find();
    });
  });
  way.addEventListener("change", () => source?.best && settle());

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
