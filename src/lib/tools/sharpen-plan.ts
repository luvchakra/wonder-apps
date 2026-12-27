/** The model makes everything four times wider and taller. */
export const GROW = 4;
const TILE = 256;
/** Each piece sees a little of its neighbours, so the joins don't show. */
const MARGIN = 16;

export type Piece = { x: number; y: number; w: number; h: number; keep: { x: number; y: number; w: number; h: number } };

/** Cuts a picture into overlapping pieces, with the part of each to keep. */
export function pieces(width: number, height: number): Piece[] {
  const step = TILE - 2 * MARGIN;
  const cuts = (size: number) => {
    const count = Math.max(1, Math.ceil(size / step));
    return Array.from({ length: count }, (_, i) => {
      const [from, to] = [Math.round((size * i) / count), Math.round((size * (i + 1)) / count)];
      const [start, end] = [Math.max(0, from - MARGIN), Math.min(size, to + MARGIN)];
      return { start, size: end - start, from, length: to - from };
    });
  };
  return cuts(height).flatMap((v) => cuts(width).map((h) => ({ x: h.start, y: v.start, w: h.size, h: v.size, keep: { x: h.from, y: v.from, w: h.length, h: v.length } })));
}

/** How much each step of shrinking and growing back is tried on the picture to see what it loses. */
export const TRIES = [1.5, 2, 3, 4, 6, 8, 12];

/**
 * How far the picture can shrink before real detail goes. A sharp picture loses detail at once; a blurry one
 * loses nothing, because the detail was never there. `lost` is the share lost at each of TRIES.
 */
export function shrinkFor(lost: number[]) {
  const last = lost.findLastIndex((share) => share < 0.045);
  return last < 0 ? 1 : Math.max(1, TRIES[last] / 2);
}

/** The size to work at: small enough for the blur to close up, and for the device to finish soon. */
export function workSize(width: number, height: number, shrink: number, maxPixels: number) {
  const scale = Math.min(1 / shrink, Math.sqrt(maxPixels / (width * height)));
  return { w: Math.max(16, Math.round(width * scale)), h: Math.max(16, Math.round(height * scale)) };
}
