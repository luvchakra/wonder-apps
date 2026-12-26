export type Paper = "4x6" | "5x7" | "a4";

/** Paper size and unprintable edge, in millimetres. */
export const PAPERS: Record<Paper, { short: number; long: number; edge: number }> = {
  "4x6": { short: 101.6, long: 152.4, edge: 3 },
  "5x7": { short: 127, long: 177.8, edge: 3 },
  a4: { short: 210, long: 297, edge: 6 },
};
const GAP = 2;

/** Fits as many photos as possible on the paper, turning the paper if that holds more. Sizes in millimetres. */
export function layOut({ short, long, edge }: { short: number; long: number; edge: number }, w: number, h: number) {
  const plans = [
    [short, long],
    [long, short],
  ].map(([width, height]) => {
    const fit = (space: number, side: number) => Math.max(0, Math.floor((space - edge * 2 + GAP) / (side + GAP) + 1e-6));
    const [across, down] = [fit(width, w), fit(height, h)];
    const left = (width - across * (w + GAP) + GAP) / 2;
    const top = (height - down * (h + GAP) + GAP) / 2;
    const spots = Array.from({ length: across * down }, (_, i): [number, number] => [left + (i % across) * (w + GAP), top + Math.floor(i / across) * (h + GAP)]);
    return { width, height, spots };
  });
  return plans[1].spots.length > plans[0].spots.length ? plans[1] : plans[0];
}
