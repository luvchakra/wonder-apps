/** The model looks at pictures of exactly this many pixels each way. */
export const SIDE = 320;

const MEAN = [0.485, 0.456, 0.406];
const SPREAD = [0.229, 0.224, 0.225];

/** RGBA pixels, SIDE by SIDE, in the order and range the model was trained on. */
export function toInput(pixels: Uint8ClampedArray) {
  const count = SIDE * SIDE;
  let top = 1;
  for (let i = 0; i < pixels.length; i += 4) top = Math.max(top, pixels[i], pixels[i + 1], pixels[i + 2]);
  const input = new Float32Array(count * 3);
  for (let p = 0; p < count; p++) for (let c = 0; c < 3; c++) input[c * count + p] = (pixels[p * 4 + c] / top - MEAN[c]) / SPREAD[c];
  return input;
}

/** The model's answer as 0 (background) to 255 (subject), or null when nothing stands out. */
export function toMask(output: Float32Array) {
  let [low, high] = [Infinity, -Infinity];
  for (const v of output) {
    low = Math.min(low, v);
    high = Math.max(high, v);
  }
  if (!(high > 0.2) || high - low < 0.1) return null;
  // Clears the faint haze around the subject and closes the faint holes in it.
  return Uint8ClampedArray.from(output, (v) => (((v - low) / (high - low) - 0.1) / 0.8) * 255);
}

export type Box = { x: number; y: number; w: number; h: number };

/** Where the subject is, with a margin, as parts of 1. Null when it already fills most of the picture. */
export function subjectBox(mask: Uint8ClampedArray): Box | null {
  let [left, top, right, bottom] = [SIDE, SIDE, -1, -1];
  mask.forEach((v, p) => {
    if (v < 64) return;
    const x = p % SIDE;
    const y = Math.floor(p / SIDE);
    left = Math.min(left, x);
    right = Math.max(right, x);
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  });
  if (right < 0) return null;
  const across = (right - left + 1) * 0.12 + 3;
  const down = (bottom - top + 1) * 0.12 + 3;
  const x = Math.max(0, left - across) / SIDE;
  const y = Math.max(0, top - down) / SIDE;
  const w = Math.min(SIDE, right + 1 + across) / SIDE - x;
  const h = Math.min(SIDE, bottom + 1 + down) / SIDE - y;
  return w * h > 0.8 ? null : { x, y, w, h };
}
