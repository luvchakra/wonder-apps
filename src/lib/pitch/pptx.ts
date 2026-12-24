import "server-only";
import JSZip from "jszip";
import PptxGenJS from "pptxgenjs";
import type { Run } from "./fill";
import { W, type Color, type Drawn, type El } from "./layout";
import { palette } from "./palette";
import type { Pack } from "./schema";

/** A picture for a file: PNG or JPEG bytes. PowerPoint can't be relied on to show WebP. */
export type Picture = { type: string; bytes: Buffer; w: number; h: number };
export type Pictures = Map<string, Picture>;

const FONT = "Arial";
/** The theme slot each colour lives in, so changing the theme in PowerPoint restyles the deck. */
const SLOT: Record<Color, string> = { ink: "tx1", white: "bg1", dark: "tx2", soft: "bg2", accent: "accent1", second: "accent2", muted: "accent3", gap: "accent4", line: "accent5", pale: "accent6" };
const xml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/** A real PowerPoint file: editable text, native tables and chart, speaker notes, one layout per kind of slide. */
export async function buildPptx(p: Pack, slides: Drawn[], pictures: Pictures): Promise<Buffer> {
  const hex = palette(p.theme);
  const pres = new PptxGenJS();
  pres.layout = "LAYOUT_WIDE";
  pres.title = `${p.name} investor deck`;
  pres.author = "WonderApps";
  pres.company = "WonderApps";
  pres.theme = { headFontFace: FONT, bodyFontFace: FONT };

  for (const [name, bg, num] of [["Light", "white", "muted"], ["Dark", "dark", "pale"], ["Cover", "dark", null]] as [string, Color, Color | null][]) {
    const cover = name === "Cover";
    pres.defineSlideMaster({
      title: name,
      background: { color: hex[bg] },
      objects: [{ placeholder: { options: { name: "title", type: "title", x: 0.6, y: cover ? 2.15 : 0.78, w: cover ? 6.3 : W - 1.2, h: cover ? 2.1 : 1, margin: 0, fontSize: 30, bold: true, align: "left", valign: "top", color: SLOT[bg === "white" ? "ink" : "white"] as never }, text: "" } }],
      ...(num ? { slideNumber: { x: W - 1.6, y: 7.03, w: 1, h: 0.24, align: "right", fontSize: 10, color: SLOT[num], fontFace: FONT, margin: 0 } as never } : {}),
    });
  }

  slides.forEach((s, n) => {
    const slide = pres.addSlide({ masterName: n === 0 ? "Cover" : s.dark ? "Dark" : "Light" });
    s.els.forEach((e, i) => draw(pres, slide, e, i, hex, pictures));
    if (s.notes) slide.addNotes(s.notes.replaceAll("**", ""));
  });
  return themed((await pres.write({ outputType: "nodebuffer" })) as Buffer, p, hex);
}

const run = (r: Run, o: object) => ({ text: r.text, options: { ...o, ...(r.bold ? { bold: true } : {}), ...(r.gap ? { bold: true, color: SLOT.gap } : {}) } });

function draw(pres: PptxGenJS, slide: PptxGenJS.Slide, e: El, i: number, hex: Record<Color, string>, pictures: Pictures) {
  const objectName = `${e.k} ${i + 1}`;
  if (e.k === "rect") return slide.addShape(e.r ? "roundRect" : "rect", { objectName, x: e.x, y: e.y, w: e.w, h: e.h, fill: { color: SLOT[e.fill] }, ...(e.r ? { rectRadius: e.r } : {}) });
  if (e.k === "oval") return slide.addShape("ellipse", { objectName, x: e.x, y: e.y, w: e.w, h: e.h, fill: { color: SLOT[e.fill] } });
  if (e.k === "image") {
    const pic = pictures.get(e.id);
    if (!pic) return;
    const data = `${pic.type};base64,${pic.bytes.toString("base64")}`;
    const ratio = pic.w / pic.h;
    if (e.fit === "left") {
      const w = Math.min(e.w, e.h * ratio);
      return slide.addImage({ objectName, data, altText: e.alt, x: e.x, y: e.y, w, h: w / ratio });
    }
    // Cover: fill the box, cropping what doesn't fit, from the top left like the page does.
    const wide = ratio > e.w / e.h;
    const iw = wide ? e.h * ratio : e.w;
    const ih = wide ? e.h : e.w / ratio;
    return slide.addImage({ objectName, data, altText: e.alt, x: e.x, y: e.y, w: iw, h: ih, sizing: { type: "crop", x: 0, y: 0, w: e.w, h: e.h } });
  }
  if (e.k === "table") {
    return slide.addTable(
      e.cells.map((r, y) =>
        r.map((c, x) => ({
          text: c.map((q) => run(q, { fontSize: e.size, fontFace: FONT, bold: y === 0 || x === 0 || !!q.bold, color: y === 0 ? SLOT.white : x === 0 ? SLOT.ink : SLOT[e.highlight && x === 1 ? "ink" : "muted"] })) as never,
          options: { fill: { color: y === 0 ? SLOT.dark : e.highlight && x === 1 ? SLOT.soft : SLOT.white }, valign: "middle" as const, margin: [0.06, 0.12, 0.06, 0.12] as never, border: [{ type: "none" }, { type: "none" }, { type: "solid", pt: 0.75, color: hex.line }, { type: "none" }] as never },
        })),
      ),
      { objectName, x: e.x, y: e.y, w: e.w, colW: e.cols, rowH: e.rowH },
    );
  }
  if (e.k === "bars") {
    return slide.addChart("bar" as never, e.series.map((s) => ({ name: s.name, labels: e.labels, values: s.values })), {
      objectName, x: e.x, y: e.y, w: e.w, h: e.h, barDir: "col", barGrouping: "clustered", barGapWidthPct: 60, chartColors: e.series.map((s) => hex[s.color]),
      showTitle: true, title: `Revenue and costs, ${e.unit}`, titleFontSize: 13, titleColor: hex.muted, titleFontFace: "+mn-lt",
      showLegend: true, legendPos: "b", legendFontSize: 13, legendColor: hex.muted, legendFontFace: "+mn-lt",
      showValue: true, dataLabelPosition: "outEnd", dataLabelFontSize: 13, dataLabelColor: hex.ink, dataLabelFontFace: "+mn-lt", dataLabelFormatCode: "#,##0.##",
      catAxisLabelFontSize: 13, catAxisLabelColor: hex.muted, catAxisLabelFontFace: "+mn-lt", valAxisHidden: true, valGridLine: { style: "none" }, catGridLine: { style: "none" },
    } as never);
  }
  const base = { fontSize: e.size, color: SLOT[e.color], bold: !!e.bold };
  const text = e.paras.flatMap((q, n) =>
    q.runs.map((r, j) => {
      const last = j === q.runs.length - 1;
      return run(r, {
        ...base,
        ...(q.size ? { fontSize: q.size } : {}),
        ...(q.color ? { color: SLOT[q.color] } : {}),
        ...(q.bold ? { bold: true } : {}),
        ...(q.href ? { hyperlink: { url: q.href } } : {}),
        ...(e.bullet && j === 0 ? { bullet: { indent: 14 } } : {}),
        ...(e.after ? { paraSpaceAfter: e.after } : {}),
        ...(last && n < e.paras.length - 1 ? { breakLine: true } : {}),
      });
    }),
  );
  if (e.title) return slide.addText(text as never, { placeholder: "title", objectName: "Title" } as never);
  slide.addText(text as never, { objectName, isTextBox: true, x: e.x, y: e.y, w: e.w, h: e.h, margin: 0, align: e.align ?? "left", valign: e.valign ?? "top", fit: "none" } as never);
}

/** pptxgenjs can't write theme colours, so they are put into the file afterwards. */
async function themed(file: Buffer, p: Pack, hex: Record<Color, string>): Promise<Buffer> {
  const zip = await JSZip.loadAsync(file);
  const part = "ppt/theme/theme1.xml";
  const theme = await zip.file(part)!.async("string");
  const slots = { dk1: "ink", lt1: "white", dk2: "dark", lt2: "soft", accent1: "accent", accent2: "second", accent3: "muted", accent4: "gap", accent5: "line", accent6: "pale", hlink: "accent", folHlink: "muted" } as const;
  const scheme = `<a:clrScheme name="${xml(p.name)}">${Object.entries(slots).map(([k, c]) => `<a:${k}><a:srgbClr val="${hex[c]}"/></a:${k}>`).join("")}</a:clrScheme>`;
  zip.file(part, theme.replace(/<a:clrScheme\b[\s\S]*?<\/a:clrScheme>/, () => scheme).replace(/(<a:(?:theme|fontScheme)\b[^>]*?\bname=")[^"]*"/g, (_, head: string) => `${head}${xml(p.name)}"`));
  for (const name of Object.keys(zip.files)) {
    if (/^ppt\/charts\/chart\d+\.xml$/.test(name)) {
      const s = await zip.file(name)!.async("string");
      if (s.includes('<c:crossesAt val="autoZero"/>')) zip.file(name, s.replaceAll('<c:crossesAt val="autoZero"/>', '<c:crosses val="autoZero"/>'));
    }
  }
  for (const name of Object.keys(zip.files)) if (zip.files[name].dir) delete zip.files[name];
  return zip.generateAsync({ type: "nodebuffer", compression: "DEFLATE" });
}

