import type { PDFPageProxy } from "pdfjs-dist";
import type { Worker as Reader } from "tesseract.js";
import { countTool } from "@/lib/usage/client";
import { canvasOf, decode, flat } from "./image";
import { asTable, asText, linesInOrder, type Line } from "./page-layout";
import { readPdf, wordsOf } from "./reader";
import { baseName, download, el, onFiles, run, say, size, UserError } from "./ui";

// Letters about 30 pixels tall read best: an A4 page at this many pixels across, and never a huge canvas.
const PAGE_WIDTH = 2000;
const MAX_PIXELS = 9_000_000;
/** Below this confidence, out of 100, a page may not be the right way up. */
const SIDEWAYS = 60;
const HINDI = /[\u0900-\u097f]/;
const FAILED = "The text reader could not load. Check your connection and try again. Very old browsers can’t run it.";

const kept = new Map<string, Promise<Reader>>();
let progress: (part: number) => void = () => {};

/** Starts the reader for these languages once and keeps it for the next page. */
function start(langs: string) {
  const ready = kept.get(langs);
  if (ready) return ready;
  const reader = import("tesseract.js")
    .then(async ({ createWorker, OEM }) => {
      const options = {
        workerPath: "/reader/worker.js",
        corePath: "/reader",
        langPath: "/reader",
        workerBlobURL: false,
        // Nothing is kept in the browser's storage; its normal cache holds the files.
        cacheMethod: "none",
        logger: (m: { status: string; progress: number }) => m.status === "recognizing text" && progress(m.progress),
        errorHandler: () => {},
      };
      const worker = await createWorker(langs.split("+"), OEM.LSTM_ONLY, options, { debug_file: "/dev/null" } as object);
      // Judges dark and light around each letter, so a shadow across the page doesn't hide text.
      await worker.setParameters({ thresholding_method: "2" } as Parameters<Reader["setParameters"]>[0]);
      return worker;
    })
    .catch((error) => {
      console.error(error);
      kept.delete(langs);
      throw new UserError(FAILED);
    });
  kept.set(langs, reader);
  return reader;
}

/** Specks and edges come out as stray marks. A doubtful letter or number stays, so nothing goes missing unseen. */
const keep = (text: string, sure: number) => /[\p{L}\p{N}]/u.test(text) || (text.trim() !== "" && sure > 55);

type Box = { x0: number; y0: number; x1: number; y1: number };
const boxOf = (b: Box) => ({ x: b.x0, y: b.y0, w: b.x1 - b.x0, h: b.y1 - b.y0 });

async function look(picture: HTMLCanvasElement, langs: string) {
  const reader = await start(langs);
  const { data } = await reader.recognize(picture, { rotateAuto: true }, { blocks: true, text: false });
  return data;
}

async function readPicture(picture: HTMLCanvasElement, langs: string): Promise<{ lines: Line[]; sure: number }> {
  const data = await look(picture, langs);
  // A Hindi word now and then comes out as a few English letters. Where that may have happened, the Hindi
  // reader has a second look and settles it.
  const wordsIn = (found: typeof data) => (found.blocks ?? []).flatMap((b) => b.paragraphs.flatMap((p) => p.lines.flatMap((l) => l.words)));
  const doubtful = (w: { text: string; confidence: number }) => /[a-z]/i.test(w.text) && w.confidence < 85;
  const hindi = langs !== "eng" && wordsIn(data).some(doubtful) ? wordsIn(await look(picture, "hin")).filter((w) => HINDI.test(w.text)) : [];
  const better = (word: { text: string; confidence: number; bbox: Box }) => {
    if (!hindi.length || !doubtful(word)) return undefined;
    const here = boxOf(word.bbox);
    return hindi.find(({ bbox, confidence }) => {
      const there = boxOf(bbox);
      const shared = Math.min(bbox.x1, word.bbox.x1) - Math.max(bbox.x0, word.bbox.x0);
      const level = Math.abs(there.y + there.h / 2 - here.y - here.h / 2) < Math.max(there.h, here.h) / 2;
      return level && shared > Math.max(there.w, here.w) * 0.6 && confidence > word.confidence;
    })?.text;
  };
  let part = 0;
  const lines = (data.blocks ?? []).flatMap((block) =>
    block.paragraphs.flatMap((paragraph) => {
      part++;
      return paragraph.lines
        .map((line) => {
          const words = line.words.filter(({ text, confidence }) => keep(text, confidence)).map((w) => ({ text: better(w) ?? w.text, ...boxOf(w.bbox) }));
          // The Hindi full stop is a plain upright line, and is often read as one.
          words.forEach((w, i) => (w.text = HINDI.test(words[i - 1]?.text ?? w.text) ? w.text.replace(/\|$/, "।") : w.text));
          return { ...boxOf(line.bbox), text: words.map((w) => w.text).join(" ").replace(/(?: ?।)+/g, "।"), words, part };
        })
        .filter((line, i) => /[\p{L}\p{N}]/u.test(line.text) && !(line.text.length < 3 && /^\D+$/.test(line.text) && paragraph.lines[i].confidence < 75));
    }),
  );
  return { lines, sure: data.confidence };
}

/** Reads a page; if hardly anything makes sense, it may lie sideways or upside down, so the other ways are tried too. */
async function readEitherWay(picture: HTMLCanvasElement, langs: string) {
  let best = await readPicture(picture, langs);
  if (best.sure >= SIDEWAYS) return best;
  for (const turn of [90, 270, 180]) {
    const other = await readPicture(prepare(picture, turn), langs);
    // Only a clear win counts, so a poor photo isn't turned by chance.
    if (other.sure > best.sure + 15) best = other;
    if (best.sure >= 80) break;
  }
  return best;
}

/** The picture the right way up, at a size the reader is good at. */
function prepare(image: ImageBitmap | HTMLCanvasElement, turn: number) {
  const across = turn % 180 ? image.height : image.width;
  const scale = Math.min(Math.max(1, Math.min(3, PAGE_WIDTH / across)), Math.sqrt(MAX_PIXELS / (image.width * image.height)));
  const upright = flat(image, scale);
  if (!turn) return upright;
  const side = turn % 180 !== 0;
  const { canvas, ctx } = canvasOf(side ? upright.height : upright.width, side ? upright.width : upright.height);
  ctx.translate(canvas.width / 2, canvas.height / 2);
  ctx.rotate((turn * Math.PI) / 180);
  ctx.drawImage(upright, -upright.width / 2, -upright.height / 2);
  return canvas;
}

async function draw(page: PDFPageProxy) {
  const plain = page.getViewport({ scale: 1 });
  const viewport = page.getViewport({ scale: Math.min(PAGE_WIDTH / plain.width, Math.sqrt(MAX_PIXELS / (plain.width * plain.height))) });
  const { canvas } = canvasOf(viewport.width, viewport.height);
  await page.render({ canvas, viewport, background: "#fff" }).promise;
  return canvas;
}

export function mountScan(root: HTMLElement) {
  const box = el<HTMLTextAreaElement>(root, "[data-text]");
  const langs = el<HTMLSelectElement>(root, "[data-lang]");
  const layout = el<HTMLSelectElement>(root, "[data-layout]");
  const turn = el<HTMLSelectElement>(root, "[data-turn]");
  const again = el<HTMLButtonElement>(root, "[data-again]");
  let files: File[] = [];
  let pages: Line[][] = [];
  let job = 0;

  const show = () => {
    const table = layout.value === "table";
    box.value = pages.map((lines) => (table ? asTable(lines).map((row) => row.join("\t")).join("\n") : asText(lines))).filter(Boolean).join("\n\n");
    box.wrap = table ? "off" : "soft";
    // Tab stops wide enough for the longest entry, so columns line up. Two spaces are about as wide as a letter.
    const longest = Math.max(0, ...box.value.split("\n").filter((row) => row.includes("\t")).flatMap((row) => row.split("\t").map((cell) => cell.length)));
    box.style.tabSize = String(Math.min(60, longest * 2 + 3));
  };

  const read = () => {
    const mine = ++job;
    return run(root, again, async () => {
      const found: Line[][] = [];
      const doubts: number[] = [];
      const step = (text: string) => mine === job && say(root, text);
      const take = async (picture: HTMLCanvasElement, name: string) => {
        progress = (part) => step(`Reading ${name}… ${Math.round(part * 100)}%`);
        step(kept.has(langs.value) ? `Reading ${name}…` : "Getting the text reader ready… The first time takes longer, because it loads about 4 to 6 MB.");
        const { lines, sure } = await readEitherWay(picture, langs.value);
        found.push(lines);
        doubts.push(sure);
      };
      for (const file of files) {
        if (file.type === "application/pdf" || /\.pdf$/i.test(file.name)) {
          const pdf = await readPdf(file);
          try {
            for (let n = 1; n <= pdf.numPages && mine === job; n++) {
              const page = await pdf.getPage(n);
              const words = await wordsOf(page);
              const text = words.map((w) => w.text).join("");
              // Old Hindi fonts store English letters behind the Hindi shapes, so those pages are read as pictures.
              if (text.length > 20 && (langs.value === "eng" || HINDI.test(text))) found.push(linesInOrder(words));
              else await take(await draw(page), `page ${n} of ${pdf.numPages}`);
              page.cleanup();
            }
          } finally {
            await pdf.loadingTask.destroy();
          }
        } else {
          const image = await decode(file);
          const small = Math.min(image.width, image.height) < 10;
          const picture = prepare(image, Number(turn.value));
          image.close();
          if (small) throw new UserError(`${file.name} is too small to hold any text.`);
          await take(picture, file.name);
        }
        if (mine !== job) return;
      }
      pages = found;
      show();
      el(root, "[data-work]").hidden = false;
      if (!box.value) throw new UserError("No text was found. If the picture is sideways, choose which way to turn it, then select Read again. A sharp, straight photo in good light works best.");
      const words = box.value.split(/\s+/).length;
      if (doubts.some((sure) => sure < 45)) {
        const which = doubts.length > 1 ? "At least one page has" : "This picture has";
        return say(root, `${which} no text that is clear enough to read, so what is below may be wrong. Try a sharper, straighter photo or the right language.`);
      }
      const unsure = doubts.some((sure) => sure < 70);
      say(root, `Found ${words} word${words === 1 ? "" : "s"}. ${unsure ? "Some of it was hard to read, so check it closely. A sharper, straighter photo or the right language may help." : "Check names and numbers against the page before you save."}`);
    });
  };

  onFiles(root, (picked) => {
    files = picked;
    pages = [];
    show();
    el(root, "[data-work]").hidden = true;
    void read();
  });
  again.addEventListener("click", () => files.length && void read());
  layout.addEventListener("change", show);

  const name = () => `${baseName(files[0]?.name ?? "page")}-text`;
  const text = () => {
    if (!box.value.trim()) throw new UserError("There is no text to save yet.");
    return box.value;
  };
  const save = (button: HTMLButtonElement, make: () => Promise<{ blob: Blob; ending: string }>) =>
    button.addEventListener("click", () =>
      run(root, button, async () => {
        const { blob, ending } = await make();
        download(blob, `${name()}.${ending}`);
        say(root, `Saved, ${size(blob.size)}.`);
      }),
    );
  save(el(root, "[data-word]"), async () => ({ blob: await (await import("./text-files")).wordFile(text()), ending: "docx" }));
  save(el(root, "[data-excel]"), async () => {
    const bytes = (await import("./text-files")).excelFile(text());
    return { blob: new Blob([bytes as BlobPart], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" }), ending: "xlsx" };
  });
  const copy = el<HTMLButtonElement>(root, "[data-copy]");
  copy.addEventListener("click", () =>
    run(root, copy, async () => {
      const value = text();
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        box.select();
        throw new UserError("Your browser didn’t allow copying. The text is selected, so copy it yourself.");
      }
      countTool("done");
      say(root, "Copied.");
    }),
  );
}
