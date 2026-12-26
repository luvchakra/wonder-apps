type Colour = [number, number, number];
type Pixels = { data: Uint8ClampedArray; width: number; height: number };

const gap = (a: ArrayLike<number>, i: number, b: ArrayLike<number>, j: number) =>
  Math.abs(a[i] - b[j]) + Math.abs(a[i + 1] - b[j + 1]) + Math.abs(a[i + 2] - b[j + 2]);

/** Marks the pixels that match their neighbours: the solid areas, without the blended edge between two colours. */
function solid({ data, width, height }: Pixels) {
  const flat = new Uint8Array(width * height);
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      if (data[i + 3] < 128) continue;
      const same = (j: number) => data[j + 3] < 128 || gap(data, i, data, j) < 40;
      flat[y * width + x] = Number((x === 0 || same(i - 4)) && (x === width - 1 || same(i + 4)) && (y === 0 || same(i - width * 4)) && (y === height - 1 || same(i + width * 4)));
    }
  return flat;
}

/** The colours that best stand for the picture, most used first. Never more than `most`. */
export function pickColours(pixels: Pixels, most: number, flat = solid(pixels)): Colour[] {
  const { data } = pixels;
  const bins = new Map<number, [number, number, number, number]>();
  const collect = (all: boolean) => {
    for (let p = 0; p < flat.length; p++) {
      const i = p * 4;
      if (data[i + 3] < 128 || !(all || flat[p])) continue;
      const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
      const bin = bins.get(key) ?? [0, 0, 0, 0];
      bin[0] += data[i];
      bin[1] += data[i + 1];
      bin[2] += data[i + 2];
      bin[3]++;
      bins.set(key, bin);
    }
  };
  collect(false);
  if (!bins.size) collect(true);
  const points = [...bins.values()].map(([r, g, b, n]) => ({ at: [r / n, g / n, b / n] as Colour, n })).sort((a, b) => b.n - a.n);
  if (!points.length) return [];
  const total = points.reduce((sum, p) => sum + p.n, 0);
  // Start from the commonest colour, then keep adding the one that matters most among those far from the rest.
  const centres: Colour[] = [points[0].at];
  while (centres.length < most) {
    let best: Colour | null = null;
    let top = 0;
    for (const { at, n } of points) {
      const far = Math.min(...centres.map((c) => gap(c, 0, at, 0)));
      const score = far < 36 || n < total * 0.0004 ? 0 : Math.sqrt(n) * far;
      if (score > top) [top, best] = [score, at];
    }
    if (!best) break;
    centres.push(best);
  }
  let sizes: number[] = [];
  for (let round = 0; round < 8; round++) {
    const sums = centres.map(() => [0, 0, 0, 0]);
    for (const { at, n } of points) {
      const sum = sums[nearest(centres, at, 0)];
      for (let k = 0; k < 3; k++) sum[k] += at[k] * n;
      sum[3] += n;
    }
    sums.forEach((s, c) => s[3] && (centres[c] = [s[0] / s[3], s[1] / s[3], s[2] / s[3]]));
    sizes = sums.map((s) => s[3]);
  }
  return centres
    .map((c, i) => ({ c: c.map(Math.round) as Colour, n: sizes[i] }))
    .sort((a, b) => b.n - a.n)
    .map(({ c }) => c);
}

function nearest(colours: Colour[], from: ArrayLike<number>, at: number) {
  let best = 0;
  for (let c = 1; c < colours.length; c++) if (gap(colours[c], 0, from, at) < gap(colours[best], 0, from, at)) best = c;
  return best;
}

export const CLEAR = 255;

/**
 * Gives each pixel the number of its colour. A blended edge pixel takes the colour of one of its neighbours,
 * so a black shape on white never gets a thin grey outline.
 */
export function paint(pixels: Pixels, colours: Colour[], flat = solid(pixels)) {
  const { data, width, height } = pixels;
  const map = new Uint8Array(width * height);
  const UNSET = 254;
  let open: number[] = [];
  for (let p = 0; p < map.length; p++) {
    if (data[p * 4 + 3] < 128) map[p] = CLEAR;
    else if (flat[p]) map[p] = nearest(colours, data, p * 4);
    else {
      map[p] = UNSET;
      open.push(p);
    }
  }
  for (let round = 0; round < 3 && open.length; round++) {
    const still: number[] = [];
    const done: [number, number][] = [];
    for (const p of open) {
      const [x, y] = [p % width, Math.floor(p / width)];
      let best = -1;
      for (let dy = -1; dy <= 1; dy++)
        for (let dx = -1; dx <= 1; dx++) {
          if (x + dx < 0 || x + dx >= width || y + dy < 0 || y + dy >= height) continue;
          const c = map[p + dy * width + dx];
          if (c < UNSET && (best < 0 || gap(colours[c], 0, data, p * 4) < gap(colours[best], 0, data, p * 4))) best = c;
        }
      if (best < 0) still.push(p);
      else done.push([p, best]);
    }
    for (const [p, c] of done) map[p] = c;
    open = still;
  }
  for (const p of open) map[p] = nearest(colours, data, p * 4);
  return map;
}

/** Clears the background: every pixel of the corner colour that is joined to the edge of the picture. */
export function clearBackground(map: Uint8Array, width: number, height: number) {
  const corners = [0, width - 1, (height - 1) * width, height * width - 1].map((p) => map[p]);
  const back = corners.sort((a, b) => corners.filter((c) => c === b).length - corners.filter((c) => c === a).length)[0];
  if (back === CLEAR) return;
  const queue: number[] = [];
  const visit = (p: number) => {
    if (map[p] !== back) return;
    map[p] = CLEAR;
    queue.push(p);
  };
  for (let x = 0; x < width; x++) [x, (height - 1) * width + x].forEach(visit);
  for (let y = 0; y < height; y++) [y * width, y * width + width - 1].forEach(visit);
  while (queue.length) {
    const p = queue.pop()!;
    if (p % width) visit(p - 1);
    if (p % width < width - 1) visit(p + 1);
    if (p >= width) visit(p - width);
    if (p < map.length - width) visit(p + width);
  }
}
