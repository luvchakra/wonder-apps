/**
 * Two models find the subject. "fine" looks at 1,024 by 1,024 pixels and is best for people, hair and thin
 * parts. "quick" looks at 320 by 320: rougher, but it knows things and animals too and runs on any phone.
 */
export const MODELS = {
  fine: { side: 1024, mean: [0, 0, 0], spread: [1, 1, 1], haze: 0.02, least: 0.6 },
  quick: { side: 320, mean: [0.485, 0.456, 0.406], spread: [0.229, 0.224, 0.225], haze: 0.1, least: 0.2 },
} as const;
export type Kind = keyof typeof MODELS;

/** RGBA pixels, as many each way as the model looks at, in the order and range it was trained on. */
export function toInput(pixels: Uint8ClampedArray, kind: Kind) {
  const { side, mean, spread } = MODELS[kind];
  const count = side * side;
  let top = 255;
  if (kind === "quick") {
    top = 1;
    for (let i = 0; i < pixels.length; i += 4) top = Math.max(top, pixels[i], pixels[i + 1], pixels[i + 2]);
  }
  const input = new Float32Array(count * 3);
  for (let p = 0; p < count; p++) for (let c = 0; c < 3; c++) input[c * count + p] = (pixels[p * 4 + c] / top - mean[c]) / spread[c];
  return input;
}

/** The model's answer as 0 (background) to 255 (subject), or null when nothing stands out. */
export function toMask(output: Float32Array, kind: Kind) {
  let [low, high] = [Infinity, -Infinity];
  for (const v of output) {
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  if (!(high > MODELS[kind].least) || high - low < 0.1) return null;
  // Clears the faint haze around the subject and closes the faint holes in it.
  const { haze } = MODELS[kind];
  return Uint8ClampedArray.from(output, (v) => (((v - low) / (high - low) - haze) / (1 - 2 * haze)) * 255);
}

/** Averages each value with those up to `reach` away, across and down. Edges count only what is there. */
export function blur(values: Float32Array, width: number, height: number, reach: number) {
  let from = values;
  for (const [lines, length, next, step] of [[height, width, width, 1], [width, height, 1, width]]) {
    const to = new Float32Array(from.length);
    for (let line = 0; line < lines; line++) {
      const start = line * next;
      let sum = 0;
      let count = 0;
      for (let i = 0; i < Math.min(reach, length); i++, count++) sum += from[start + i * step];
      for (let i = 0; i < length; i++) {
        if (i + reach < length) {
          sum += from[start + (i + reach) * step];
          count++;
        }
        if (i - reach > 0) {
          sum -= from[start + (i - reach - 1) * step];
          count--;
        }
        to[start + i * step] = sum / count;
      }
    }
    from = to;
  }
  return from;
}

const ramp = (from: number, to: number, v: number) => {
  const t = Math.min(1, Math.max(0, (v - from) / (to - from)));
  return t * t * (3 - 2 * t);
};

/**
 * Makes the inside of the subject solid. A model that is unsure leaves an arm or a sleeve half see-through;
 * where most of what is around is subject, that is never right. Soft edges and loose hair keep their softness.
 */
export function solidify(mask: Uint8ClampedArray, side: number) {
  const near = blur(blur(Float32Array.from(mask, (v) => v / 255), side, side, Math.round(side / 90)), side, side, Math.round(side / 90));
  return mask.map((v, p) => {
    if (v === 0 || v === 255) return v;
    const inside = ramp(0.55, 0.85, near[p]);
    return v + inside * Math.max(0, 255 * ramp(0.1, 0.6, v / 255) - v);
  });
}

/**
 * Fills what the fine model was unsure of and the quick one is certain of, such as the inside of a shoe. Where
 * the fine model saw clear background, as between the spokes of a wheel, it is right and nothing is filled.
 * When it was unsure of much of the subject, a thing it doesn't know, all the quick model found goes in.
 */
export function fillFrom(mask: Uint8ClampedArray, hint: Uint8ClampedArray, side: number) {
  let [sure, clear, doubt] = [1, 0, 0];
  hint.forEach((v, p) => {
    if (v <= 240) return;
    sure++;
    if (mask[p] < 2) clear++;
    else if (mask[p] < 150) doubt++;
  });
  const unknown = doubt > sure * 0.08 && clear < sure * 0.1;
  const near = blur(Float32Array.from(hint, (v) => v / 255), side, side, Math.round(side / 60));
  return mask.map((v, p) => Math.max(v, unknown ? hint[p] : 0, 255 * ramp(0.9, 1, near[p]) * ramp(0.02, 0.2, v / 255)));
}

/** Clears faint patches with nothing firm close by: bits of wall or ground. Loose hair starts from firm hair, so it stays. */
export function clearHaze(mask: Uint8ClampedArray, side: number) {
  const firm = blur(Float32Array.from(mask, (v) => Number(v > 115)), side, side, Math.round(side / 73));
  return mask.map((v, p) => v * ramp(0, 0.04, firm[p]));
}

/**
 * Keeps only what is in or right beside what the quick model found, with the fine model's edges. Where the fine
 * model took the ground for the subject it has no edge there, so `close` follows the quick model's own.
 */
export function onlyBeside(mask: Uint8ClampedArray, hint: Uint8ClampedArray, side: number, close = false) {
  const beside = blur(Float32Array.from(hint, (v) => v / 255), side, side, Math.round(side / (close ? 200 : 50)));
  return mask.map((v, p) => v * (close ? ramp(0.3, 0.65, beside[p]) : ramp(0.02, 0.2, beside[p])));
}

/**
 * True when the fine model has most likely kept what the subject stands on: it found far more than the quick
 * one, which was sure of its answer and lost none of it. Anything less clear, such as big loose hair, is false.
 */
export function keptTooMuch(mask: Uint8ClampedArray, hint: Uint8ClampedArray) {
  let [found, unsure, extra, missing] = [0, 0, 0, 0];
  hint.forEach((v, p) => {
    if (v > 127) found++;
    if (v > 25 && v < 230) unsure++;
    if (v < 13 && mask[p] > 230) extra++;
    if (v > 230 && mask[p] < 13) missing++;
  });
  return extra > found * 1.4 && unsure < found * 0.2 && missing < found * 0.05;
}

/** Takes away specks that touch nothing: far smaller than the largest part of the subject. */
export function dropSpecks(mask: Uint8ClampedArray, side: number) {
  const part = new Int32Array(mask.length);
  const sizes = [0];
  const queue = new Int32Array(mask.length);
  mask.forEach((v, first) => {
    if (v < 20 || part[first]) return;
    const id = sizes.length;
    let [read, write] = [0, 1];
    queue[0] = first;
    part[first] = id;
    const visit = (p: number) => {
      if (mask[p] < 20 || part[p]) return;
      part[p] = id;
      queue[write++] = p;
    };
    while (read < write) {
      const p = queue[read++];
      const x = p % side;
      if (x) visit(p - 1);
      if (x < side - 1) visit(p + 1);
      if (p >= side) visit(p - side);
      if (p < mask.length - side) visit(p + side);
    }
    sizes.push(write);
  });
  const least = sizes.reduce((a, b) => Math.max(a, b), 0) * 0.004;
  return mask.map((v, p) => (sizes[part[p]] < least ? 0 : v));
}

export type Box = { x: number; y: number; w: number; h: number };

/** Where the subject is, with a margin, as parts of 1. Null when it already fills most of the picture. */
export function subjectBox(mask: Uint8ClampedArray, side: number, most = 0.8): Box | null {
  let [left, top, right, bottom] = [side, side, -1, -1];
  mask.forEach((v, p) => {
    if (v < 64) return;
    const x = p % side;
    const y = Math.floor(p / side);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  });
  if (right < 0) return null;
  const spare = side * 0.01;
  const across = (right - left + 1) * 0.12 + spare;
  const down = (bottom - top + 1) * 0.12 + spare;
  const x = Math.max(0, left - across) / side;
  const y = Math.max(0, top - down) / side;
  const w = Math.min(side, right + 1 + across) / side - x;
  const h = Math.min(side, bottom + 1 + down) / side - y;
  return w * h > most ? null : { x, y, w, h };
}

/**
 * The colours of the subject alone and of the background alone around each spot, from a small copy of the photo.
 * At a soft edge the camera mixed the two; knowing both lets the background's share be taken out again.
 */
export function sides(pixels: Uint8ClampedArray, mask: Uint8ClampedArray, width: number, height: number) {
  const count = width * height;
  const part = (weight: (p: number) => number) => {
    const share = Float32Array.from({ length: count }, (_, p) => weight(p));
    // Close by where there is enough to go on, further away where there isn't.
    const reaches = [4, 16, 64].map((r) => Math.max(1, Math.round((r * Math.max(width, height)) / 1024)));
    const shares = reaches.map((r) => blur(share, width, height, r));
    const out = new Uint8ClampedArray(count * 4).fill(255);
    for (let c = 0; c < 3; c++) {
      const own = share.map((s, p) => s * pixels[p * 4 + c]);
      const sums = reaches.map((r) => blur(own, width, height, r));
      for (let p = 0; p < count; p++) {
        let value = pixels[p * 4 + c];
        for (let i = reaches.length - 1; i >= 0; i--) {
          const sure = Math.min(1, shares[i][p] * 8);
          if (sure > 0.001) value += sure * (sums[i][p] / shares[i][p] - value);
        }
        out[p * 4 + c] = value;
      }
    }
    return out;
  };
  // Only the firm parts say what the colour is.
  return { subject: part((p) => ramp(0.8, 1, mask[p] / 255)), background: part((p) => ramp(0.8, 1, 1 - mask[p] / 255)) };
}

/** Takes the background's colour out of the soft edge, in place. All four are RGBA pixels of one size; `mask` holds its value in alpha. */
export function cleanEdge(photo: Uint8ClampedArray, mask: Uint8ClampedArray, subject: Uint8ClampedArray, background: Uint8ClampedArray) {
  for (let i = 0; i < photo.length; i += 4) {
    const v = mask[i + 3];
    if (v < 3 || v > 252) continue;
    const a = v / 255;
    // What is left over once both colours are explained is real detail, such as a strand of hair.
    for (let c = 0; c < 3; c++) photo[i + c] = subject[i + c] + a * (photo[i + c] - a * subject[i + c] - (1 - a) * background[i + c]);
  }
}
