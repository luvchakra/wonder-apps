import tracer from "imagetracerjs";
import { canvasOf, decode } from "./image";
import { CLEAR, clearBackground, paint, pickColours } from "./trace";
import { baseName, download, el, onFiles, run, say, size, UserError } from "./ui";

// Big enough for smooth curves, small enough to finish in seconds on a phone.
const WORK = 1200;

const hex = (c: number[]) => `#${c.map((v) => v.toString(16).padStart(2, "0")).join("")}`;

/** Redraws a picture as shapes, one path for each colour. */
export function trace(pixels: ImageData, options: { colours: number; tidy: number; clear: boolean; width: number; height: number }) {
  const { width, height } = pixels;
  const found =
    options.colours === 1
      ? ([[0, 0, 0], [255, 255, 255]] as [number, number, number][])
      : pickColours(pixels, options.colours);
  if (!found.length) throw new UserError("This picture is empty: every part of it is see-through.");
  const map = paint(pixels, found);
  if (options.colours === 1) map.forEach((c, p) => c === 1 && (map[p] = CLEAR));
  else if (options.clear) clearBackground(map, width, height);

  // The tracer wants pixels, so give it one plain grey for each colour's number.
  const data = new Uint8ClampedArray(width * height * 4);
  map.forEach((c, p) => data.set(c === CLEAR ? [255, 255, 255, 0] : [c, c, c, 255], p * 4));
  const pal = [...found.map((_, c) => ({ r: c, g: c, b: c, a: 255 })), { r: 255, g: 255, b: 255, a: 0 }];
  const traced = tracer.imagedataToTracedata({ width, height, data }, { pal, colorquantcycles: 1, pathomit: options.tidy, ltres: 1, qtres: 1, rightangleenhance: true });

  const n = (v: number) => String(Math.round(v * 10) / 10);
  const paths: string[] = [];
  found.forEach((colour, c) => {
    const d = traced.layers[c]
      .filter((path) => path.segments.length > 1)
      .map((path) => {
        const [first] = path.segments;
        return `M${n(first.x1)} ${n(first.y1)}${path.segments.map((s) => (s.type === "Q" ? `Q${n(s.x2)} ${n(s.y2)} ${n(s.x3!)} ${n(s.y3!)}` : `L${n(s.x2)} ${n(s.y2)}`)).join("")}Z`;
      })
      .join("");
    // A hairline of the same colour closes the gaps that would show between neighbouring shapes.
    if (d) paths.push(`<path fill="${hex(colour)}"${options.colours === 1 ? "" : ` stroke="${hex(colour)}" stroke-width=".6"`} fill-rule="evenodd" d="${d}"/>`);
  });
  if (!paths.length) throw new UserError("Nothing was left to draw. Try more colours, or keep small details.");
  return {
    svg: `<svg xmlns="http://www.w3.org/2000/svg" width="${options.width}" height="${options.height}" viewBox="0 0 ${width} ${height}">${paths.join("")}</svg>`,
    colours: paths.length,
  };
}

export function mountSvg(root: HTMLElement) {
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const colours = el<HTMLSelectElement>(root, "[data-colours]");
  const tidy = el<HTMLSelectElement>(root, "[data-tidy]");
  const clear = el<HTMLInputElement>(root, "[data-clear]");
  const result = el<HTMLImageElement>(root, "[data-result]");
  let source: { file: File; pixels: ImageData; width: number; height: number } | null = null;
  let made: Blob | null = null;

  const draw = () =>
    run(root, go, async () => {
      if (!source) return;
      say(root, "Drawing the shapes…");
      // Lets the message show before the work holds the page for a moment.
      await new Promise((done) => setTimeout(done, 30));
      clear.disabled = colours.value === "1";
      const { svg, colours: used } = trace(source.pixels, { colours: Number(colours.value), tidy: Number(tidy.value), clear: clear.checked, width: source.width, height: source.height });
      made = new Blob([svg], { type: "image/svg+xml" });
      if (result.src) URL.revokeObjectURL(result.src);
      result.src = URL.createObjectURL(made);
      say(root, `${used} ${used === 1 ? "colour" : "colours"}, ${size(made.size)}.${made.size > 2_000_000 ? " That is large for an SVG: fewer colours make it smaller." : ""}`);
    });

  onFiles(root, ([file]) =>
    run(root, go, async () => {
      const image = await decode(file);
      const scale = Math.min(4, WORK / Math.max(image.width, image.height));
      const { canvas, ctx } = canvasOf(image.width * scale, image.height * scale);
      ctx.drawImage(image, 0, 0, canvas.width, canvas.height);
      source = { file, pixels: ctx.getImageData(0, 0, canvas.width, canvas.height), width: image.width, height: image.height };
      image.close();
      el(root, "[data-work]").hidden = false;
      void draw();
    }),
  );
  [colours, tidy, clear].forEach((control) => control.addEventListener("change", draw));
  go.addEventListener("click", () => {
    if (made && source) download(made, `${baseName(source.file.name)}.svg`);
  });
}
