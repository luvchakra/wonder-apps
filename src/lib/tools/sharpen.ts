import { canvasOf, decode, flat, toBlob } from "./image";
import { GROW, pieces, shrinkFor, TRIES, workSize, type Piece } from "./sharpen-plan";
import { baseName, download, el, onFiles, run, say, size, UserError } from "./ui";

const FAILED = "The sharpening tool could not load. Check your connection and try again. Very old browsers can’t run it.";
const MAX_SOURCE = 12_000_000;

type Reply = { ready?: true; output?: Float32Array; failed?: string };
type Picture = HTMLCanvasElement;

let crew: Promise<Worker[]> | null = null;

const answer = (worker: Worker, message: unknown, hand: Transferable[] = []) =>
  new Promise<Reply>((resolve, reject) => {
    worker.onmessage = ({ data }: MessageEvent<Reply>) => (data.failed ? reject(new Error(data.failed)) : resolve(data));
    worker.onerror = () => reject(new Error("The worker could not start."));
    worker.postMessage(message, hand);
  });

/** Loads the model once and starts a few workers with it; they stay for the next picture. */
function start() {
  crew ??= (async () => {
    const [wasm, model] = await Promise.all(
      ["/cutout/run/runner.wasm", "/sharpen/model.onnx"].map(async (path) => {
        const response = await fetch(path);
        if (!response.ok) throw new Error(`${path}: ${response.status}`);
        return new Uint8Array(await response.arrayBuffer());
      }),
    );
    // Leave a core free, so the page stays quick to the touch.
    const count = Math.min(4, Math.max(1, (navigator.hardwareConcurrency || 2) - 1));
    const workers = Array.from({ length: count }, () => new Worker("/sharpen/worker.mjs", { type: "module" }));
    try {
      await Promise.all(workers.map((worker) => answer(worker, { wasm, model })));
    } catch (error) {
      workers.forEach((worker) => worker.terminate());
      throw error;
    }
    return workers;
  })().catch((error) => {
    console.error(error);
    crew = null;
    throw new UserError(FAILED);
  });
  return crew;
}

function grey(picture: Picture) {
  const { data } = picture.getContext("2d")!.getImageData(0, 0, picture.width, picture.height);
  return Float32Array.from({ length: data.length / 4 }, (_, i) => 0.3 * data[i * 4] + 0.59 * data[i * 4 + 1] + 0.11 * data[i * 4 + 2]);
}

/** How far this photo can shrink before it loses real detail. */
function measure(photo: Picture) {
  const fit = Math.min(1, 1000 / Math.max(photo.width, photo.height));
  const small = flat(photo, fit);
  const real = grey(small);
  const lost = (by: number) => {
    const back = canvasOf(small.width, small.height);
    back.ctx.drawImage(flat(small, 1 / by), 0, 0, small.width, small.height);
    return grey(back.canvas).reduce((sum, v, i) => sum + (v - real[i]) ** 2, 0);
  };
  const all = lost(16) || 1;
  return shrinkFor(TRIES.map((by) => lost(by) / all)) / fit;
}

function cut(from: Picture, piece: Piece) {
  const { data } = from.getContext("2d")!.getImageData(piece.x, piece.y, piece.w, piece.h);
  const count = piece.w * piece.h;
  const input = new Float32Array(count * 3);
  for (let i = 0; i < count; i++) for (let c = 0; c < 3; c++) input[c * count + i] = data[i * 4 + c] / 255;
  return input;
}

function put(onto: CanvasRenderingContext2D, piece: Piece, output: Float32Array) {
  const [w, h] = [piece.w * GROW, piece.h * GROW];
  const count = w * h;
  const pixels = new ImageData(w, h);
  for (let i = 0; i < count; i++) {
    for (let c = 0; c < 3; c++) pixels.data[i * 4 + c] = output[c * count + i] * 255;
    pixels.data[i * 4 + 3] = 255;
  }
  const { keep } = piece;
  const [left, top] = [piece.x * GROW, piece.y * GROW];
  onto.putImageData(pixels, left, top, keep.x * GROW - left, keep.y * GROW - top, keep.w * GROW, keep.h * GROW);
}

/** Null when another job took over. */
async function sharpen(photo: Picture, shrink: number, still: () => boolean, progress: (part: number) => void) {
  const workers = await start();
  const { w, h } = workSize(photo.width, photo.height, shrink, workers.length > 2 ? 600_000 : 300_000);
  const small = canvasOf(w, h);
  small.ctx.drawImage(flat(photo, Math.max(w / photo.width, h / photo.height)), 0, 0, w, h);
  const result = canvasOf(w * GROW, h * GROW);
  const queue = pieces(w, h);
  const total = queue.length;
  let done = 0;
  try {
    await Promise.all(
      workers.map(async (worker) => {
        for (let piece = queue.shift(); piece && still(); piece = queue.shift()) {
          const input = cut(small.canvas, piece);
          const { output } = await answer(worker, { input, w: piece.w, h: piece.h }, [input.buffer]);
          if (!still()) return;
          put(result.ctx, piece, output!);
          progress(++done / total);
        }
      }),
    );
  } catch (error) {
    console.error(error);
    workers.forEach((worker) => worker.terminate());
    crew = null;
    throw new UserError("Your device ran out of memory for this photo. Close other tabs and try again.");
  }
  return still() ? result.canvas : null;
}

export function mountSharpen(root: HTMLElement) {
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const strength = el<HTMLSelectElement>(root, "[data-strength]");
  const bigger = el<HTMLSelectElement>(root, "[data-size]");
  const before = el<HTMLCanvasElement>(root, "[data-before]");
  const after = el<HTMLCanvasElement>(root, "[data-after]");
  const slider = el<HTMLInputElement>(root, "[data-slide]");
  let source: { file: File; photo: Picture; shrink: number } | null = null;
  let made: Picture | null = null;
  let job = 0;

  const slide = () => el(root, "[data-compare]").style.setProperty("--at", `${slider.value}%`);
  slider.addEventListener("input", slide);

  /** What gets saved: the photo's own size or twice that, but never more than was really worked out. */
  const outSize = () => {
    const { photo } = source!;
    const scale = Math.min(Number(bigger.value), made!.width / photo.width);
    return [Math.round(photo.width * scale), Math.round(photo.height * scale)] as const;
  };
  const draw = () => {
    const [w, h] = outSize();
    const shown = Math.min(1, 1600 / Math.max(w, h));
    for (const [view, picture] of [[before, source!.photo], [after, made!]] as const) {
      view.width = Math.round(w * shown);
      view.height = Math.round(h * shown);
      const ctx = view.getContext("2d")!;
      ctx.imageSmoothingQuality = "high";
      ctx.drawImage(flat(picture, Math.min(1, (w * shown) / picture.width)), 0, 0, view.width, view.height);
    }
    slide();
  };

  const work = () => {
    const mine = ++job;
    const still = () => mine === job;
    return run(root, go, async () => {
      if (!source) return;
      say(root, "Getting ready… The first photo takes longer, because the tool loads about 8 MB.");
      const result = await sharpen(source.photo, source.shrink * Number(strength.value), still, (part) => still() && say(root, `Sharpening… ${Math.round(part * 100)}%`));
      if (!result) return;
      made = result;
      el(root, "[data-work]").hidden = false;
      draw();
      const [w, h] = outSize();
      say(root, `Done, ${w} × ${h} pixels. Move the slider to compare. Still soft? Choose Strong. Looks painted? Choose Light.`);
    }).finally(() => {
      // A job that was overtaken must not switch the button back on.
      if (!still()) go.disabled = true;
    });
  };

  onFiles(root, ([file]) => {
    const mine = ++job;
    void run(root, go, async () => {
      say(root, "Opening the photo…");
      const image = await decode(file);
      const photo = flat(image, Math.min(1, Math.sqrt(MAX_SOURCE / (image.width * image.height))));
      image.close();
      if (mine !== job) return;
      if (Math.min(photo.width, photo.height) < 16) throw new UserError("This picture is too small to sharpen.");
      source = { file, photo, shrink: measure(photo) };
      made = null;
      await work();
    });
  });
  strength.addEventListener("change", () => void work());
  bigger.addEventListener("change", () => {
    if (!made) return;
    draw();
    const [w, h] = outSize();
    say(root, `It will be saved at ${w} × ${h} pixels.`);
  });

  go.addEventListener("click", () =>
    run(root, go, async () => {
      if (!source || !made) return;
      const [w, h] = outSize();
      const out = canvasOf(w, h);
      out.ctx.drawImage(flat(made, Math.min(1, w / made.width)), 0, 0, w, h);
      const blob = await toBlob(out.canvas, "image/jpeg", 0.93);
      download(blob, `${baseName(source.file.name)}-sharp.jpg`);
      say(root, `Saved, ${size(blob.size)}.`);
    }),
  );
}
