import { count, runs, type Run, type Values } from "./fill";
import { plural, rupees, summary } from "./model";
import type { ModelInputs, Slide } from "./schema";

/**
 * Turns a slide's content into positioned elements, in inches on a 13.333 x 7.5 slide. The page
 * (components/dashboard/pitch/Slide.tsx) and the PowerPoint file (pptx.ts) both draw these same
 * elements, so what is on screen is what is in the file. Nothing here draws.
 */
export const W = 13.333;
export const H = 7.5;
const M = 0.6;
const CW = W - 2 * M;

/** Names, not hex: the page and the file each map them to the app's own theme. */
export type Color = "ink" | "muted" | "accent" | "second" | "dark" | "soft" | "white" | "line" | "gap" | "pale";

export type Para = { runs: Run[]; size?: number; color?: Color; bold?: boolean; href?: string };
export type El =
  | { k: "rect"; x: number; y: number; w: number; h: number; fill: Color; r?: number }
  | { k: "oval"; x: number; y: number; w: number; h: number; fill: Color }
  | { k: "image"; x: number; y: number; w: number; h: number; id: string; alt: string; fit: "cover" | "left"; framed?: boolean }
  | { k: "text"; x: number; y: number; w: number; h: number; paras: Para[]; size: number; color: Color; bold?: boolean; align?: "left" | "center" | "right"; valign?: "top" | "middle" | "bottom"; bullet?: boolean; after?: number; title?: boolean }
  | { k: "table"; x: number; y: number; w: number; cols: number[]; rowH: number[]; cells: Run[][][]; size: number; highlight: boolean }
  | { k: "bars"; x: number; y: number; w: number; h: number; labels: string[]; series: { name: string; values: number[]; color: Color }[]; unit: string };

export type Drawn = { bg: Color; dark: boolean; title: string; notes: string; els: El[] };
type Ctx = { name: string; logo: string; logoDark: string; stamp: string; model: ModelInputs; values: Values };

/* --- text measuring: Arial's average widths, a little generous, so text never outgrows its box --- */
const LINE = 1.17 / 72;
function lines(text: string, w: number, size: number, bold = false) {
  const per = (w * 72) / (size * (bold ? 0.56 : 0.515));
  let n = 1;
  let used = 0;
  for (const word of text.replaceAll("**", "").split(/\s+/)) {
    const len = word.length + (used ? 1 : 0);
    if (used && used + len > per) {
      n++;
      used = word.length;
    } else used += len;
  }
  return n;
}
export const textHeight = (text: string, w: number, size: number, bold = false) => lines(text, w, size, bold) * size * LINE;
const fits = (list: string[], w: number, h: number, sizes: number[], after = 0) => sizes.find((s) => list.reduce((t, x) => t + textHeight(x, w, s) + after / 72, 0) <= h) ?? sizes[sizes.length - 1];

const p = (text: string, o: Omit<Para, "runs"> = {}): Para => ({ runs: runs(text), ...o });
const t = (text: string, x: number, y: number, w: number, h: number, size: number, color: Color, o: Partial<Extract<El, { k: "text" }>> = {}): El => ({ k: "text", x, y, w, h, paras: [p(text)], size, color, ...o });
const list = (items: string[], x: number, y: number, w: number, h: number, sizes: number[], color: Color): El => ({ k: "text", x, y, w, h, paras: items.map((i) => p(i)), size: fits(items, w - 0.25, h, sizes, 7), color, bullet: true, after: 7 });

const TOP = 1.95;
const BOTTOM = 6.78;

function frame(s: Slide, c: Ctx, dark = false): El[] {
  const size = lines(s.title, CW, 30, true) > 1 ? 27 : 30;
  return [
    ...(s.eyebrow ? [t(s.eyebrow, M, 0.45, 8, 0.28, 12, dark ? "pale" : "accent", { bold: true })] : []),
    t(s.title, M, 0.78, CW, 1.0, size, dark ? "white" : "ink", { bold: true, title: true, valign: "top" }),
    t([c.name, c.stamp].filter(Boolean).join("  ·  "), M, 7.03, 7, 0.24, 10, dark ? "pale" : "muted", { valign: "middle" }),
    ...(s.foot ? [t(s.foot, M, 6.74, CW, 0.24, 10, dark ? "pale" : "muted", { valign: "middle" })] : []),
  ];
}

function body(s: Slide, c: Ctx): El[] {
  switch (s.kind) {
    case "cover":
      return [
        { k: "image", x: M, y: 0.7, w: 3.9, h: 0.72, id: c.logoDark, alt: c.name, fit: "left" },
        t(s.title, M, 2.15, 6.3, 2.1, lines(s.title, 6.3, 42, true) > 3 ? 34 : 42, "white", { bold: true, title: true, valign: "top" }),
        t(s.line, M, 4.4, 5.9, 1.3, 18, "pale"),
        t(["Investor deck", c.stamp].filter(Boolean).join("  ·  "), M, 6.45, 6, 0.3, 14, "white", { bold: true }),
        t(c.values.contact, M, 6.78, 6, 0.28, 13, "pale"),
        { k: "image", x: 7.35, y: 1.95, w: 5.4, h: 3.375, id: s.image, alt: `${c.name} on screen`, fit: "cover", framed: true },
      ];

    case "points": {
      if (s.lead) {
        const h = (BOTTOM - TOP - 0.2 * (s.items.length - 1)) / s.items.length;
        return [
          { k: "rect", x: M, y: TOP, w: 4.1, h: BOTTOM - TOP, fill: "dark", r: 0.16 },
          t(s.lead, M + 0.4, TOP + 0.4, 3.3, BOTTOM - TOP - 0.8, fits([s.lead], 3.3, BOTTOM - TOP - 0.9, [24, 22, 20, 18]), "white", { bold: true, valign: "middle" }),
          ...s.items.flatMap((it, i): El[] => {
            const y = TOP + i * (h + 0.2);
            return [
              { k: "rect", x: 5.0, y, w: W - M - 5.0, h, fill: "soft", r: 0.12 },
              { k: "text", x: 5.35, y, w: W - M - 5.0 - 0.7, h, size: 15, color: "ink", valign: "middle", after: 4, paras: [p(it.h, { bold: true, size: 18 }), p(it.b, { color: "muted" })] },
            ];
          }),
        ];
      }
      const four = s.items.length === 4;
      const cols = four ? 2 : s.items.length;
      const gap = 0.3;
      const w = (CW - gap * (cols - 1)) / cols;
      const h = four ? (BOTTOM - TOP - gap) / 2 : 4.3;
      // Cards in one row share the tallest heading's height, so their text starts on one line.
      const heads = s.items.map((it) => textHeight(it.h, w - 0.8 - (four ? 0.75 : 0), 20, true));
      return s.items.flatMap((it, i): El[] => {
        const x = M + (i % cols) * (w + gap);
        const y = TOP + Math.floor(i / cols) * (h + gap);
        const row = Math.floor(i / cols) * cols;
        const head = Math.max(...heads.slice(row, row + cols));
        const num: El[] = [
          { k: "oval", x: x + 0.4, y: y + 0.38, w: 0.5, h: 0.5, fill: "accent" },
          t(String(i + 1), x + 0.4, y + 0.38, 0.5, 0.5, 16, "white", { bold: true, align: "center", valign: "middle" }),
        ];
        const tx = four ? x + 1.15 : x + 0.4;
        const ty = four ? y + 0.42 : y + 1.2;
        const tw = w - (four ? 1.5 : 0.8);
        return [
          { k: "rect", x, y, w, h, fill: "soft", r: 0.14 },
          ...num,
          t(it.h, tx, ty, tw, head + 0.05, 20, "ink", { bold: true }),
          t(it.b, tx, ty + head + 0.14, tw, y + h - (ty + head + 0.14) - 0.2, fits([it.b], tw, y + h - (ty + head + 0.34), [16, 15, 14]), "muted"),
        ];
      });
    }

    case "steps": {
      const n = s.items.length;
      const gap = 0.35;
      const w = (CW - gap * (n - 1)) / n;
      const y = 2.75;
      const head = Math.max(...s.items.map((it) => textHeight(it.h, w, 19, true)));
      return [
        { k: "rect", x: M + 0.35, y: y + 0.335, w: (w + gap) * (n - 1), h: 0.03, fill: "line" },
        ...s.items.flatMap((it, i): El[] => {
          const x = M + i * (w + gap);
          return [
            { k: "oval", x, y, w: 0.7, h: 0.7, fill: i === n - 1 ? "second" : "accent" },
            t(String(i + 1), x, y, 0.7, 0.7, 20, "white", { bold: true, align: "center", valign: "middle" }),
            t(it.h, x, y + 1.0, w, head + 0.05, 19, "ink", { bold: true }),
            t(it.b, x, y + 1.0 + head + 0.14, w, 2.3, 15, "muted"),
          ];
        }),
      ];
    }

    case "product": {
      const h = (4.5 - 0.1 * (s.items.length - 1)) / s.items.length;
      return [
        { k: "image", x: M, y: TOP, w: 7.2, h: 4.5, id: s.image, alt: s.caption, fit: "cover", framed: true },
        t(s.caption, M, 6.5, 7.2, 0.26, 11, "muted"),
        ...s.items.map((it, i): El => ({ k: "text", x: 8.25, y: TOP + i * (h + 0.1), w: W - M - 8.25, h, size: 15, color: "muted", valign: "middle", after: 4, paras: [p(it.h, { bold: true, size: 18, color: "ink" }), p(it.b)] })),
      ];
    }

    case "figures": {
      const n = s.items.length;
      const gap = 0.3;
      const w = (CW - gap * (n - 1)) / n;
      const h = s.so ? 3.45 : 4.3;
      const size = n > 3 ? 34 : 44;
      return [
        ...s.items.flatMap((f, i): El[] => {
          const x = M + i * (w + gap);
          return [
            { k: "rect", x, y: TOP, w, h, fill: "soft", r: 0.14 },
            t(f.value, x + 0.35, TOP + 0.35, w - 0.7, 0.85, lines(f.value, w - 0.7, size, true) > 1 ? 30 : size, "accent", { bold: true, valign: "middle" }),
            t(f.label, x + 0.35, TOP + 1.35, w - 0.7, h - 2.15, 16, "ink"),
            t(f.source, x + 0.35, TOP + h - 0.68, w - 0.7, 0.5, 11, "muted", { valign: "bottom" }),
          ];
        }),
        ...(s.so
          ? ([
              { k: "rect", x: M, y: TOP + h + 0.3, w: CW, h: BOTTOM - TOP - h - 0.3, fill: "dark", r: 0.14 },
              t(s.so, M + 0.4, TOP + h + 0.3, CW - 0.8, BOTTOM - TOP - h - 0.3, 17, "white", { bold: true, valign: "middle" }),
            ] as El[])
          : []),
      ];
    }

    case "table": {
      const raw = s.widths?.length === s.cols.length ? s.widths : s.cols.map(() => 1);
      const total = raw.reduce((a, b) => a + b, 0);
      const cols = raw.map((x) => (x / total) * CW);
      const room = BOTTOM - TOP - (s.after ? 0.75 : 0);
      const all = [s.cols, ...s.rows];
      const heights = (size: number) => all.map((r) => Math.max(...r.map((x, i) => textHeight(x, (cols[i] ?? 1) - 0.24, size, i === 0))) + 0.2);
      const size = [15, 14, 13, 12].find((z) => heights(z).reduce((a, b) => a + b, 0) <= room) ?? 11;
      const need = heights(size);
      const spare = Math.max(0, room - need.reduce((a, b) => a + b, 0));
      const rowH = need.map((x) => x + Math.min(0.22, spare / need.length));
      const end = TOP + rowH.reduce((a, b) => a + b, 0);
      return [
        { k: "table", x: M, y: TOP, w: CW, cols, rowH, cells: all.map((r) => r.map((x) => runs(x))), size, highlight: s.highlight },
        ...(s.after ? [t(s.after, M, end + 0.15, CW, 0.6, 15, "ink", { bold: true, valign: "middle" })] : []),
      ];
    }

    case "status": {
      const n = s.stats.length;
      const w = CW / n;
      const half = (CW - 0.3) / 2;
      const y = 3.6;
      const col = (x: number, title: string, items: string[], fill: Color, ink: Color): El[] => [
        { k: "rect", x, y, w: half, h: BOTTOM - y, fill, r: 0.14 },
        t(title, x + 0.4, y + 0.28, half - 0.8, 0.35, 17, fill === "dark" ? "white" : "accent", { bold: true }),
        list(items, x + 0.4, y + 0.78, half - 0.8, BOTTOM - y - 0.98, [15, 14, 13, 12], ink),
      ];
      return [
        ...s.stats.flatMap((x, i): El[] => [t(x.value, M + i * w, 1.85, w - 0.2, 0.75, lines(x.value, w - 0.2, 40, true) > 1 ? 28 : 40, "accent", { bold: true, valign: "middle" }), t(x.label, M + i * w, 2.65, w - 0.3, 0.75, 14, "muted")]),
        ...col(M, "Works today", s.done, "soft", "ink"),
        ...col(M + half + 0.3, "Still to prove", s.next, "dark", "white"),
      ];
    }

    case "columns": {
      const n = s.cols.length;
      const gap = 0.3;
      const w = (CW - gap * (n - 1)) / n;
      const h = 4.5;
      return s.cols.flatMap((c0, i): El[] => {
        const x = M + i * (w + gap);
        const first = i === 0;
        return [
          { k: "rect", x, y: TOP, w, h, fill: first ? "dark" : "soft", r: 0.14 },
          t(c0.h, x + 0.38, TOP + 0.35, w - 0.76, 0.4, 20, first ? "white" : "ink", { bold: true }),
          ...(c0.sub ? [t(c0.sub, x + 0.38, TOP + 0.78, w - 0.76, 0.3, 14, first ? "pale" : "accent", { bold: true })] : []),
          list(c0.items, x + 0.38, TOP + 1.3, w - 0.76, h - 1.55, [16, 15, 14, 13], first ? "white" : "ink"),
        ];
      });
    }

    case "money": {
      const m = summary(c.model);
      const lakh = (n: number) => Math.round(n / 1e4) / 10;
      const big = Math.max(...m.years.flatMap((y) => [y.revenue, y.costs])) >= 2e7;
      const u = (n: number) => (big ? Math.round(n / 1e5) / 100 : lakh(n));
      const kpi: [string, string][] = [
        [rupees(m.need), `most cash needed, reached in ${m.lowest}`],
        [m.breakEven ?? "After year 3", "first month that pays for itself, and stays so"],
        [rupees(m.marginPerCustomer), `left each month from one ${c.model.customer}, after AI, hosting, support and payment fees`],
        [count(m.years[2].customers), `paying ${plural(c.model.customer)} at the end of year 3`],
      ];
      return [
        { k: "bars", x: M, y: TOP, w: 7.3, h: 4.5, labels: ["Year 1", "Year 2", "Year 3"], unit: big ? "₹ crore" : "₹ lakh", series: [{ name: "Revenue", values: m.years.map((y) => u(y.revenue)), color: "accent" }, { name: "Costs", values: m.years.map((y) => u(y.revenue - y.gross + y.costs)), color: "muted" }] },
        ...kpi.flatMap(([v, l], i): El[] => {
          const y = TOP + i * 1.16;
          return [t(v, 8.35, y, 4.38, 0.5, 26, "accent", { bold: true, valign: "middle" }), t(l, 8.35, y + 0.5, 4.38, 0.55, 14, "muted")];
        }),
      ];
    }

    case "team": {
      const v = c.values;
      const h = (BOTTOM - TOP - 0.55 - 0.15 * (s.needs.length - 1)) / s.needs.length;
      return [
        { k: "rect", x: M, y: TOP, w: 6.2, h: BOTTOM - TOP, fill: "dark", r: 0.16 },
        t(v.founder, M + 0.45, TOP + 0.45, 5.3, 0.5, 24, "white", { bold: true }),
        t("Founder", M + 0.45, TOP + 0.98, 5.3, 0.3, 14, "pale", { bold: true }),
        { k: "text", x: M + 0.45, y: TOP + 1.5, w: 5.3, h: BOTTOM - TOP - 1.9, paras: [p(v.background), p(v.others)], size: fits([v.background, v.others], 5.3, BOTTOM - TOP - 2, [16, 15, 14, 13, 12], 10), color: "white", after: 10 },
        t("Who joins next", 7.2, TOP, 5.5, 0.4, 18, "accent", { bold: true }),
        ...s.needs.flatMap((it, i): El[] => {
          const y = TOP + 0.55 + i * (h + 0.15);
          return [
            { k: "rect", x: 7.2, y, w: W - M - 7.2, h, fill: "soft", r: 0.12 },
            { k: "text", x: 7.55, y, w: W - M - 7.2 - 0.7, h, size: 15, color: "muted", valign: "middle", after: 4, paras: [p(it.h, { bold: true, size: 18, color: "ink" }), p(it.b)] },
          ];
        }),
      ];
    }

    case "ask": {
      const v = c.values;
      const top = Math.max(...s.uses.map((u) => u.pct), 1);
      const step = Math.min(0.78, 3.6 / s.uses.length);
      return [
        t(v.raise, M, 1.95, 5.4, 1.2, lines(v.raise, 5.4, 48, true) > 1 ? 26 : 48, "white", { bold: true, valign: "middle" }),
        { k: "text", x: M, y: 3.2, w: 5.4, h: 0.7, size: 15, color: "pale", paras: [p(`To last ${v.runway}. ${v.instrument}`)] },
        t("What it must achieve", M, 4.15, 5.4, 0.35, 16, "white", { bold: true }),
        list(s.goals, M, 4.58, 5.4, 2.1, [15, 14, 13], "white"),
        t("Where it goes", 6.9, 1.95, 5.8, 0.35, 16, "white", { bold: true }),
        ...s.uses.flatMap((u, i): El[] => {
          const y = 2.5 + i * step;
          const full = 5.0;
          return [
            t(u.label, 6.9, y, 5.0, 0.3, 14, "pale"),
            { k: "rect", x: 6.9, y: y + 0.33, w: Math.max(0.1, (u.pct / top) * full), h: 0.24, fill: "accent", r: 0.06 },
            t(`${u.pct}%`, 6.9 + (u.pct / top) * full + 0.12, y + 0.28, 0.8, 0.34, 15, "white", { bold: true, valign: "middle" }),
          ];
        }),
      ];
    }

    case "sources": {
      const two = s.items.length > 7;
      const per = two ? Math.ceil(s.items.length / 2) : s.items.length;
      const w = two ? (CW - 0.5) / 2 : CW;
      return [s.items.slice(0, per), s.items.slice(per)].filter((x) => x.length).map((part, i): El => ({ k: "text", x: M + i * (w + 0.5), y: 1.95, w, h: 4.7, size: fits(part.map((x) => x.label), w, 4.7, [16, 15, 14, 13, 12, 11], 10), color: "ink", after: 10, paras: part.map((x) => p(x.label, { href: x.url })) }));
    }
  }
}

export function drawSlide(s: Slide, c: Ctx): Drawn {
  const dark = s.kind === "cover" || s.kind === "ask";
  return { bg: dark ? "dark" : "white", dark, title: s.title, notes: s.notes, els: [...(s.kind === "cover" ? [] : frame(s, c, dark)), ...body(s, c)] };
}
