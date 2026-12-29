/** Axes that fit the data: the lines use the whole graph, and the marks stay round numbers. */
export type Axis = { lo: number; hi: number; ticks: number[] };

/** `fromZero`: bars and filled shapes must start at zero. A line whose values are all high may start higher, so its changes can be seen. */
export function fitAxis(values: number[], { whole = false, fromZero = true, cap }: { whole?: boolean; fromZero?: boolean; cap?: number } = {}): Axis {
  const max = Math.max(0, ...values);
  const min = Math.min(max, ...values);
  if (max <= 0) return { lo: 0, hi: 1, ticks: whole ? [0, 1] : [0, 0.5, 1] };
  const base = !fromZero && min > max / 2 && min < max ? min : 0;
  const raw = (max - base) / 4;
  const p = Math.pow(10, Math.floor(Math.log10(raw)));
  let step = ([1, 2, 2.5, 5, 10].find((m) => m * p >= raw * 0.999) ?? 10) * p;
  if (whole) step = Math.max(1, Math.ceil(step - 1e-9));
  const lo = Math.floor(base / step + 1e-9) * step;
  let hi = Math.ceil(max / step - 1e-9) * step;
  if (cap != null && max <= cap) hi = Math.min(hi, cap);
  const ticks: number[] = [];
  for (let t = lo; t <= hi + step * 1e-6; t += step) ticks.push(Number(t.toPrecision(10)));
  return { lo, hi, ticks };
}

/** The days a line chart shows: from the first day any line has a value to the last. */
export function daysWithData(days: string[], lines: (number | null)[][]): [number, number] {
  const has = (i: number) => lines.some((l) => l[i] != null);
  let from = 0;
  let to = days.length - 1;
  while (from < to && !has(from)) from++;
  while (to > from && !has(to)) to--;
  return days.length && has(from) ? [from, to + 1] : [0, days.length];
}
