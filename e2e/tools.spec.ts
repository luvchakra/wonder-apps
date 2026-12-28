import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { degrees, PDFDocument, rgb } from "@cantoo/pdf-lib";
import { expect, test as base, type BrowserContext, type ConsoleMessage, type Locator, type Page, type Route } from "@playwright/test";
import { unzipSync, zipSync } from "fflate";
import { FILES_HOST } from "../src/content/files-host";
import jsQR from "jsqr";
import { burn } from "@kenjiuno/msgreader/lib/Burner";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";
import { exams } from "../src/content/exams";
import { parentOf, tools } from "../src/content/tools";

/**
 * Uses every free tool in a real browser and checks the files it saves. Each test also fails if a tool
 * page logs an error or sends anything anywhere: the site promises that files never leave the browser.
 */
const test = base.extend<{ quiet: void; expected: RegExp | null }>({
  /** Errors that a test causes on purpose. */
  expected: [null, { option: true }],
  quiet: [
    async ({ context, baseURL, expected }, use) => {
      const problems: string[] = [];
      context.on("weberror", (e) => problems.push(e.error().message));
      // The Hindi text reader mentions two settings it no longer has; that is not a fault.
      // While it records a trace, Playwright itself asks again for a picture that can't be read, and the page's rules
      // refuse that. Such a message names no script; one caused by a tool does.
      const byTheRecorder = (m: ConsoleMessage) => !m.location().url && /connect.*'blob:.*connect-src/i.test(m.text());
      context.on("console", (m) => m.type() === "error" && !/^Warning: Parameter not found: /.test(m.text()) && !byTheRecorder(m) && problems.push(m.text()));
      context.on("request", (r) => {
        // Large models come from our file host; the tests answer for it.
        if (r.method() === "GET" && r.url().startsWith(`${FILES_HOST}/`)) return;
        if (r.method() !== "GET" || (!/^(blob|data):/.test(r.url()) && !r.url().startsWith(baseURL!))) problems.push(`unexpected request ${r.method()} ${r.url()}`);
      });
      // While a tool works, only its progress bar may show, and nothing that saves may be pressed.
      await context.addInitScript(() => {
        new MutationObserver(() => {
          const tool = document.querySelector(".tool");
          if (!tool?.querySelector("[data-busy]:not([hidden])")) return;
          const open = tool.querySelector(":is(.go, .save):not([data-stop]):enabled");
          // Before its script is here, the tool's buttons are only out of sight.
          if (open && tool.hasAttribute("data-ready")) console.error(`“${open.textContent}” can be pressed while the tool works`);
          const seen = [...tool.querySelectorAll("*")].find((part) => !part.closest("[data-busy]") && part.checkVisibility({ visibilityProperty: true }));
          if (seen) console.error(`${seen.outerHTML.slice(0, 80)} shows while the tool works`);
        }).observe(document, { subtree: true, childList: true, attributes: true });
      });
      await use();
      expect(problems.filter((problem) => !expected?.test(problem))).toEqual([]);
    },
    { auto: true },
  ],
});

const dir = mkdtempSync(join(tmpdir(), "tools-"));
const save = (name: string, bytes: Uint8Array | string) => (writeFileSync(join(dir, name), bytes), join(dir, name));

async function open(context: BrowserContext, path: string) {
  const page = await context.newPage();
  await page.goto(path);
  await page.locator(".tool[data-ready]").waitFor();
  return page;
}
const give = (page: Page, ...files: string[]) => page.setInputFiles("[data-drop] input", files);
async function saved(page: Page, act: () => Promise<void>) {
  const [file] = await Promise.all([page.waitForEvent("download"), act()]);
  return { name: file.suggestedFilename(), bytes: readFileSync(await file.path()) };
}
/** Ink on unevenly lit paper, as a phone would photograph it. */
async function signaturePhoto(maker: Page) {
  const data = await maker.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1400, height: 600 });
    const x = c.getContext("2d")!;
    const g = x.createLinearGradient(0, 0, 1400, 600);
    g.addColorStop(0, "#d8d4cc");
    g.addColorStop(1, "#8f8b84");
    x.fillStyle = g;
    x.fillRect(0, 0, 1400, 600);
    x.strokeStyle = "#1a2450";
    x.lineWidth = 16;
    x.beginPath();
    x.moveTo(200, 400);
    x.bezierCurveTo(500, 0, 700, 700, 1200, 200);
    x.stroke();
    return c.toDataURL("image/jpeg").split(",")[1];
  });
  return Buffer.from(data, "base64");
}
const status = (page: Page) => page.locator("[data-status]");

/** A noisy picture, which is hard to compress. */
async function picture(context: BrowserContext, width: number, height: number, type = "image/jpeg") {
  const page = await context.newPage();
  const data = await page.evaluate(
    ([w, h, t]) => {
      const c = Object.assign(document.createElement("canvas"), { width: w, height: h });
      const x = c.getContext("2d")!;
      for (let i = 0; i < 6000; i++) {
        x.fillStyle = `hsl(${(i * 47) % 360} 70% 50%)`;
        x.fillRect((i * 7919) % w, (i * 104729) % h, w / 25, h / 25);
      }
      return c.toDataURL(t, 0.95).split(",")[1];
    },
    [width, height, type] as [number, number, string],
  );
  await page.close();
  return Buffer.from(data, "base64");
}
function jpegSize(b: Buffer) {
  for (let i = 2; i < b.length; i += 2 + b.readUInt16BE(i + 2)) if (b[i + 1] >= 0xc0 && b[i + 1] <= 0xc2) return [b.readUInt16BE(i + 7), b.readUInt16BE(i + 5)];
  return [0, 0];
}
async function pdf(name: string, pages: number, prepare?: (doc: PDFDocument) => void) {
  const doc = await PDFDocument.create();
  for (let i = 0; i < pages; i++) doc.addPage([300 + i, 400]).drawText(`Page ${i + 1}`, { x: 20, y: 350 });
  prepare?.(doc);
  return save(name, await doc.save());
}

test("images become a PDF in the chosen order, upright", async ({ context }) => {
  const wide = await picture(context, 800, 400);
  // The same picture stored sideways: EXIF orientation 6.
  const exif = Buffer.from("ffe1002245786966000049492a00080000000100120103000100000006000000000000000000", "hex").subarray(0, 36);
  const page = await open(context, "/tools/jpg-to-pdf");
  await give(
    page,
    save("wide.jpg", wide),
    save("turned.jpg", Buffer.concat([wide.subarray(0, 2), exif, wide.subarray(2)])),
    save("p.png", await picture(context, 300, 300, "image/png")),
    save("w.webp", await picture(context, 200, 100, "image/webp")),
  );
  await page.getByRole("button", { name: "Move turned.jpg up" }).click();
  await page.selectOption("[data-paper]", "image");
  await page.selectOption("[data-margin]", "0");
  const out = await saved(page, () => page.click("[data-go]"));
  const sizes = (await PDFDocument.load(out.bytes)).getPages().map((p) => [p.getWidth(), p.getHeight()]);
  expect(sizes).toEqual([
    [300, 600],
    [600, 300],
    [225, 225],
    [150, 75],
  ]);
  await page.selectOption("[data-paper]", "a4");
  const a4 = await saved(page, () => page.click("[data-go]"));
  expect((await PDFDocument.load(a4.bytes)).getPages().map((p) => Math.round(p.getWidth()))).toEqual([595, 842, 595, 842]);
});

for (const kb of [20, 50, 100]) {
  test(`compresses under ${kb} KB`, async ({ context }) => {
    const page = await open(context, `/tools/compress-image-to-${kb}kb`);
    await give(page, save("big.jpg", await picture(context, 2400, 1800)));
    const out = await saved(page, () => page.getByRole("button", { name: /^Download big/ }).click());
    expect(out.bytes.length <= kb * 1000 && out.bytes.length > kb * 600, `${out.bytes.length} bytes`).toBe(true);
    expect(jpegSize(out.bytes)[0] > 100).toBe(true);
  });
}

test("compresses several, zips them, and reports a broken image", async ({ context }) => {
  const page = await open(context, "/tools/compress-image");
  await give(page, save("a.jpg", await picture(context, 900, 900)), save("a.png", await picture(context, 2400, 2400, "image/png")), save("bad.jpg", "nope"));
  await status(page).filter({ hasText: "2 images are ready" }).waitFor();
  expect(await page.locator("[data-list]").innerText()).toMatch(/bad\.jpg could not be opened/);
  const out = await saved(page, () => page.click("[data-zip]"));
  expect(Object.keys(unzipSync(out.bytes))).toEqual(["a-100kb.jpg", "a-100kb (2).jpg"]);
});

test("photo resizer gives exact pixels inside the KB range", async ({ context }) => {
  const page = await open(context, "/tools/photo-resizer");
  await give(page, save("me.jpg", await picture(context, 1500, 2000)));
  await page.selectOption("[data-preset]", "200,230,20,50");
  const out = await saved(page, () => page.click("[data-go]"));
  expect(jpegSize(out.bytes)).toEqual([200, 230]);
  expect(out.bytes.length >= 20480 && out.bytes.length <= 50000, `${out.bytes.length}`).toBe(true);
  expect(out.bytes.readUInt16BE(14)).toBe(300);
  await page.fill("[data-max]", "5");
  await page.click("[data-go]");
  await status(page).filter({ hasText: "minimum KB must be lower" }).waitFor();
});

test("signature resizer whitens paper and reaches the minimum size", async ({ context }) => {
  const maker = await context.newPage();
  const photo = await signaturePhoto(maker);
  const page = await open(context, "/tools/signature-resizer");
  await give(page, save("sig.jpg", photo));
  const out = await saved(page, () => page.click("[data-go]"));
  expect(jpegSize(out.bytes)).toEqual([140, 60]);
  expect(out.bytes.length >= 10240 && out.bytes.length <= 20000, `${out.bytes.length}`).toBe(true);
  const [white, dark] = await maker.evaluate(async (b64) => {
    const img = Object.assign(new Image(), { src: `data:image/jpeg;base64,${b64}` });
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: 140, height: 60 });
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, 0);
    const d = x.getImageData(0, 0, 140, 60).data;
    let [w, k] = [0, 0];
    for (let i = 0; i < d.length; i += 4) (d[i] > 240 && w++, d[i] < 110 && k++);
    return [w / 8400, k / 8400];
  }, out.bytes.toString("base64"));
  expect(white > 0.8 && dark > 0.01, `white ${white}, dark ${dark}`).toBe(true);
});

test("every exam's files come out inside the limits of its notice", async ({ context }) => {
  test.setTimeout(120_000);
  const maker = await context.newPage();
  const ink = await signaturePhoto(maker);
  const photo = await picture(context, 1500, 2000);
  for (const exam of exams) {
    const page = await open(context, `/tools/${exam.slug}`);
    for (const f of exam.files) {
      await give(page, save("file.jpg", f.ink ? ink : photo));
      await status(page).filter({ hasText: "Drag the picture" }).waitFor();
      await page.locator("[data-preset]").selectOption({ label: f.what });
      await expect(page.locator("[data-whiten]")).toBeChecked({ checked: !!f.ink });
      const out = await saved(page, () => page.click("[data-go]"));
      const where = `${exam.name} ${f.what}: ${out.bytes.length}`;
      expect(jpegSize(out.bytes), where).toEqual([f.width, f.height]);
      // Whichever way the form counts a KB.
      expect(out.bytes.length >= f.min * 1024 && out.bytes.length <= f.max * 1000, where).toBe(true);
    }
    await page.close();
  }
});

test("the exam list has every exam, links to its page and sets its sizes", async ({ context }) => {
  const page = await open(context, "/tools/exam-photo-signature-size");
  for (const exam of exams) await expect(page.locator(`h3 a[href="/tools/${exam.slug}"]`)).toHaveText(exam.name);
  await page.locator("[data-preset]").selectOption({ label: "GATE: signature" });
  await expect(page.locator("[data-width]")).toHaveValue("560");
  await expect(page.locator("[data-max]")).toHaveValue("300");
});

test("merges PDFs in order, keeps form answers, refuses a protected file", async ({ context }) => {
  const form = await pdf("form.pdf", 1, (doc) => {
    const field = doc.getForm().createTextField("name");
    field.setText("Asha");
    field.addToPage(doc.getPage(0), { x: 20, y: 100 });
  });
  const page = await open(context, "/tools/merge-pdf");
  await give(page, await pdf("three.pdf", 3), form);
  await page.getByRole("button", { name: "Move form.pdf up" }).click();
  const out = await saved(page, () => page.click("[data-go]"));
  const doc = await PDFDocument.load(out.bytes);
  expect(doc.getPages().map((p) => p.getWidth())).toEqual([300, 300, 301, 302]);
  expect(doc.getForm().getFields().length).toBe(0);
  expect(doc.getPage(0).node.Resources()!.toString().includes("/XObject")).toBe(true);
  await give(page, await pdf("locked.pdf", 1, (d) => d.encrypt({ userPassword: "x", ownerPassword: "y" })));
  await page.click("[data-go]");
  await status(page).filter({ hasText: "password-protected" }).waitFor();
});

test("splits by range and into single pages", async ({ context }) => {
  const page = await open(context, "/tools/split-pdf");
  await give(page, await pdf("ten.pdf", 10));
  await page.fill("[data-pages]", "8-10, 1");
  const out = await saved(page, () => page.click("[data-go]"));
  expect((await PDFDocument.load(out.bytes)).getPages().map((p) => p.getWidth())).toEqual([307, 308, 309, 300]);
  await page.fill("[data-pages]", "9-12");
  await page.click("[data-go]");
  await status(page).filter({ hasText: "which has 10 pages" }).waitFor();
  await page.getByLabel("Every page as its own PDF").check();
  const zip = await saved(page, () => page.click("[data-go]"));
  const names = Object.keys(unzipSync(zip.bytes));
  expect(names.length).toBe(10);
  expect(names[0]).toBe("ten-page-01.pdf");
});

test("removes a known password, and says so when it is wrong or not needed", async ({ context }) => {
  const page = await open(context, "/tools/remove-pdf-password");
  await give(page, await pdf("bank.pdf", 2, (d) => d.encrypt({ userPassword: "ASHA 1990", ownerPassword: "other" })));
  await page.fill("[data-password]", "asha 1990");
  await page.click("[data-go]");
  await status(page).filter({ hasText: "doesn’t open bank.pdf" }).waitFor();
  await page.fill("[data-password]", "ASHA 1990");
  const out = await saved(page, () => page.click("[data-go]"));
  expect(out.name).toBe("bank-unlocked.pdf");
  expect((await PDFDocument.load(out.bytes)).getPageCount()).toBe(2);
  await give(page, await pdf("open.pdf", 1));
  await page.fill("[data-password]", "x");
  await page.click("[data-go]");
  await status(page).filter({ hasText: "already opens without a password" }).waitFor();
});

test("fills a sheet with passport photos at their printed size", async ({ context }) => {
  const page = await open(context, "/tools/passport-photo-sheet");
  await give(page, save("face.jpg", await picture(context, 1200, 1600)));
  const out = await saved(page, () => page.click("[data-go]"));
  await status(page).filter({ hasText: "8 photos" }).waitFor();
  const sheet = (await PDFDocument.load(out.bytes)).getPage(0);
  expect([Math.round(sheet.getWidth()), Math.round(sheet.getHeight())]).toEqual([432, 288]);
  await page.selectOption("[data-paper]", "a4");
  await page.selectOption("[data-format]", "jpg");
  const jpg = await saved(page, () => page.click("[data-go]"));
  expect(jpegSize(jpg.bytes)).toEqual([2480, 3508]);
  expect(jpg.bytes.readUInt16BE(14)).toBe(300);
});

test("prints a name and date under a photo", async ({ context }) => {
  const page = await open(context, "/tools/photo-with-name-and-date");
  await give(page, save("me.jpg", await picture(context, 900, 1200)));
  await page.click("[data-go]");
  await status(page).filter({ hasText: "Type the name" }).waitFor();
  await page.fill("[data-name]", "ASHA RAO");
  await page.fill("[data-date]", "2026-12-01");
  const out = await saved(page, () => page.click("[data-go]"));
  expect(jpegSize(out.bytes)).toEqual([200, 230]);
  expect(out.bytes.length >= 20480 && out.bytes.length <= 50000, `${out.bytes.length}`).toBe(true);
  // The strip is white with dark writing; the noisy picture above it is neither.
  const [white, dark] = await page.evaluate(async (b64) => {
    const img = Object.assign(new Image(), { src: `data:image/jpeg;base64,${b64}` });
    await img.decode();
    const c = Object.assign(document.createElement("canvas"), { width: 200, height: 46 });
    const x = c.getContext("2d")!;
    x.drawImage(img, 0, -184);
    const d = x.getImageData(0, 2, 200, 44).data;
    let [w, k] = [0, 0];
    for (let i = 0; i < d.length; i += 4) (d[i] > 225 && d[i + 2] > 225 && w++, d[i] < 90 && d[i + 2] < 90 && k++);
    return [w / 8800, k / 8800];
  }, out.bytes.toString("base64"));
  expect(white > 0.6 && dark > 0.03, `white ${white}, dark ${dark}`).toBe(true);
});

test("increases the size of a JPG and a PNG without touching the picture", async ({ context }) => {
  const page = await open(context, "/tools/increase-image-size-in-kb");
  for (const [type, kb] of [["image/jpeg", 300], ["image/png", 90]] as const) {
    const original = await picture(context, 120, 120, type);
    await give(page, save(type === "image/png" ? "s.png" : "s.jpg", original));
    await page.fill("[data-target]", String(kb));
    const out = await saved(page, () => page.click("[data-go]"));
    expect(out.bytes.length >= kb * 1024 && out.bytes.length < kb * 1024 + 200, `${out.bytes.length}`).toBe(true);
    const same = await page.evaluate(
      async ([a, b]) => {
        const px = await Promise.all(
          [a, b].map(async (src) => {
            const img = Object.assign(new Image(), { src });
            await img.decode();
            const c = Object.assign(document.createElement("canvas"), { width: 120, height: 120 });
            c.getContext("2d")!.drawImage(img, 0, 0);
            return c.toDataURL();
          }),
        );
        return px[0] === px[1];
      },
      [original, out.bytes].map((b) => `data:${type};base64,${b.toString("base64")}`),
    );
    expect(same).toBe(true);
  }
  await page.fill("[data-target]", "1");
  await page.click("[data-go]");
  await status(page).filter({ hasText: "already" }).waitFor();
});

/** The words on each page, and how many pictures it draws. */
async function read(bytes: Uint8Array) {
  const doc = await getDocument({ data: new Uint8Array(bytes), useWasm: false, verbosity: 0 }).promise;
  const pages = [];
  for (let i = 1; i <= doc.numPages; i++) {
    const page = await doc.getPage(i);
    const text = (await page.getTextContent()).items.map((t) => ("str" in t ? t.str : "")).join(" ").replace(/\s+/g, " ");
    pages.push({ text, images: (await page.getOperatorList()).fnArray.filter((f) => f === 85).length });
  }
  return pages;
}
const utf8 = (text: string) => new TextEncoder().encode(text);

test("turns an exported chat with photos into a PDF, however long", async ({ context }) => {
  const lines = ["12/05/2024, 9:41\u202fpm - Messages and calls are end-to-end encrypted.", "12/05/2024, 9:42\u202fpm - Asha Rao: नमस्ते! See you soon 😀", "12/05/2024, 9:43\u202fpm - Ravi: IMG-1.jpg (file attached)", "The new sofa", "13/05/2024, 8:00\u202fam - Ravi: AUD-2.opus (file attached)", "13/05/2024, 8:01\u202fam - Ravi: IMG-9.jpg (file attached)"];
  for (let i = 1; i <= 1500; i++) lines.push(`14/05/2024, 10:00\u202fam - ${i % 3 ? "Asha Rao" : "Ravi"}: Message number ${i}`);
  lines.push(`14/05/2024, 10:05\u202fam - Asha Rao: ${"long story ".repeat(1200)}THE END`);
  const zip = zipSync({
    "WhatsApp Chat with Ravi.txt": utf8(lines.join("\n")),
    "IMG-1.jpg": await picture(context, 800, 600),
    "IMG-9.jpg": utf8("broken"),
    "AUD-2.opus": utf8("sound"),
    "notes.txt": utf8("Milk\nEggs"),
  });
  const page = await open(context, "/tools/whatsapp-chat-to-pdf");
  await give(page, save("WhatsApp Chat with Ravi.zip", zip));
  await expect(page.locator("[data-loaded]")).toHaveText("Ravi: 1,506 messages, 2 photos");
  await expect(page.locator("[data-me]")).toHaveValue("Asha Rao");
  const out = await saved(page, () => page.click("[data-go]"));
  expect(out.name).toBe("Chat Ravi.pdf");
  await status(page).filter({ hasText: "1 picture could not be opened" }).waitFor();
  const pages = await read(out.bytes);
  const all = pages.map((p) => p.text).join(" ");
  // Hindi and the emoji are pictures; so is the photo.
  expect(pages[0].images).toBe(3);
  expect(pages[0].text).toContain("The new sofa");
  expect(all).toContain("[Voice or audio: AUD-2.opus]");
  for (const i of [1, 750, 1500]) expect(all).toContain(`Message number ${i} `);
  expect(all).toContain("THE END");
  expect(all.match(/\blong\b/g)).toHaveLength(1200);
  await give(page, save("other.txt", "Milk\nEggs"));
  await status(page).filter({ hasText: "doesn’t look like a chat" }).waitFor();
});

type Line = [text: string, x: number, y: number, size?: number];
/** Made-up shipping labels in the two layouts sellers get: the label on top of an A4 page, its invoice below. */
async function labelPdf(name: string, pages: { lines: Line[]; frame: [number, number, number, number]; dash?: number }[]) {
  const doc = await PDFDocument.create();
  for (const { lines, frame, dash } of pages) {
    const page = doc.addPage([595, 842]);
    const [x, y, width, height] = frame;
    page.drawRectangle({ x, y: 842 - y - height, width, height, borderWidth: 1, borderColor: rgb(0, 0, 0) });
    for (let i = 0; i < 40; i++) page.drawRectangle({ x: x + 20 + i * 4, y: 842 - y - 120, width: i % 3 ? 1 : 2, height: 40, color: rgb(0, 0, 0) });
    if (dash) for (let at = 10; at < 580; at += 8) page.drawRectangle({ x: at, y: 842 - dash, width: 4, height: 0.7, color: rgb(0, 0, 0) });
    for (const [text, left, top, size = 8] of lines) page.drawText(text, { x: left, y: 842 - top, size });
  }
  return save(name, await doc.save());
}
const meesho = (sku: string, size: string, qty: string, courier = "Valmo") => ({
  frame: [20, 20, 555, 800] as [number, number, number, number],
  lines: [
    ["Customer Address", 30, 40, 9], ["Asha Rao, 12 Lake Road, Pune", 30, 52], [courier, 400, 40, 12],
    ["Product Details", 30, 330, 9],
    ["SKU", 30, 345], ["Size", 180, 345], ["Qty", 260, 345], ["Color", 320, 345], ["Order No.", 420, 345],
    [sku, 30, 358], [size, 180, 358], [qty, 260, 358], ["Red", 320, 358], ["1234567890_1", 420, 358],
    ["TAX INVOICE", 260, 385, 9], ["Original For Recipient", 420, 385], ["Description", 30, 400], ["Total Rs.450.00", 400, 500],
  ] as Line[],
});
const flipkart = (sku: string, qty: string) => ({
  frame: [188, 28, 219, 350] as [number, number, number, number],
  dash: 392,
  lines: [
    ["E-Kart Logistics", 200, 45, 10], ["Ravi, 4 Hill Street, Delhi", 200, 60],
    ["SKU ID | Description", 200, 300], ["QTY", 380, 300], [`1 ${sku} | Cotton kurta for women, red`, 200, 314, 7], [qty, 385, 314], ["and white", 200, 324, 7],
    ["Tax Invoice", 260, 415, 11], ["Grand Total 900.00", 400, 600],
  ] as Line[],
});

test("cuts marketplace labels from their invoices and sorts them by SKU", async ({ context }) => {
  const page = await open(context, "/tools/meesho-flipkart-label-crop");
  await give(page, await labelPdf("meesho.pdf", [meesho("KURTA-10", "XL", "2"), meesho("KURTA-2", "M", "1", "Delhivery"), meesho("KURTA-10", "L", "1")]), await labelPdf("flipkart.pdf", [flipkart("BAG_7", "3")]));
  await expect(page.locator("[data-loaded]")).toHaveText("4 labels found");
  await expect(page.locator("[data-totals] li")).toHaveText(["BAG_73", "KURTA-21", "KURTA-103"]);
  await expect(status(page)).toHaveText("");
  // The first label is as wide as its frame, and ends above the invoice.
  const shape = await page.locator("canvas[data-page]").evaluate((c: HTMLCanvasElement) => [c.width / 2, c.height / 2]);
  expect(shape[0]).toBeGreaterThan(555);
  expect(shape[0]).toBeLessThan(570);
  expect(shape[1]).toBeGreaterThan(345);
  expect(shape[1]).toBeLessThan(365);
  const out = await saved(page, () => page.click("[data-go]"));
  expect(out.name).toBe("labels.pdf");
  const pages = await read(out.bytes);
  expect(pages.map((p) => /(BAG_7|KURTA-\d+) /.exec(p.text)?.[1])).toEqual(["BAG_7", "KURTA-2", "KURTA-10", "KURTA-10"]);
  const made = await PDFDocument.load(out.bytes);
  expect(made.getPage(0).getSize()).toEqual({ width: 288, height: 432 });
  await page.selectOption("[data-paper]", "a4");
  await page.selectOption("[data-sort]", "courier");
  const sheet = await saved(page, () => page.click("[data-go]"));
  const [only, ...more] = await read(sheet.bytes);
  expect(more).toEqual([]);
  expect(only.text.match(/Delhivery|E-Kart|Valmo/g)).toEqual(["Delhivery", "E-Kart", "Valmo", "Valmo"]);
  // The visitor can move the cut.
  await page.locator("[data-lower]").fill("-20");
  await expect.poll(() => page.locator("canvas[data-page]").evaluate((c: HTMLCanvasElement) => c.height / 2)).toBeLessThan(shape[1] - 50);
  // A page that is only an invoice is no label.
  await give(page, await pdf("plain.pdf", 1), await labelPdf("invoice.pdf", [{ frame: [20, 20, 555, 700], lines: [["Tax Invoice", 260, 40]] }]));
  await status(page).filter({ hasText: "1 page holds only an invoice" }).waitFor();
});

/** A made-up statement: 120 transactions over three pages, amounts set right as banks do. */
async function statementPdf(name: string, wrongAt = 0) {
  const doc = await PDFDocument.create();
  const font = await doc.embedFont("Helvetica");
  let balance = 10_000;
  for (let p = 0; p < 3; p++) {
    const page = doc.addPage([595, 842]);
    const put = (text: string, x: number, y: number) => page.drawText(text, { x, y: 842 - y, size: 7, font });
    const right = (n: number, x: number, y: number) => {
      const text = n.toLocaleString("en-IN", { minimumFractionDigits: 2 });
      put(text, x - font.widthOfTextAtSize(text, 7), y);
    };
    put("Sample Bank, account 000000000000", 30, 40);
    [["Date", 40], ["Narration", 120], ["Chq./Ref.No.", 290], ["Withdrawal Amt.", 370], ["Deposit Amt.", 450], ["Closing Balance", 515]].forEach(([t, x]) => put(t as string, x as number, 90));
    for (let i = 0; i < 40; i++) {
      const n = p * 40 + i + 1;
      const y = 105 + i * 16;
      const change = n % 5 ? -(n * 10 + 0.25) : 5000.5;
      balance = Math.round((balance + change) * 100) / 100;
      put(`${String((n % 28) + 1).padStart(2, "0")}/${String(4 + p).padStart(2, "0")}/24`, 30, y);
      put(`UPI-PAYMENT ${n}`, 75, y);
      put(String(400000 + n), 290, y);
      right(Math.abs(change), change < 0 ? 425 : 495, y);
      right(balance + (n === wrongAt ? 1 : 0), 570, y);
      if (n % 3 === 0) put("SAMPLE SHOP", 75, y + 8);
    }
    put(`Page ${p + 1} of 3`, 280, 800);
  }
  return { path: save(name, await doc.save()), closing: balance };
}

test("turns a bank statement into Excel, CSV and Tally, and refuses one that doesn’t add up", async ({ context }) => {
  const page = await open(context, "/tools/bank-statement-to-excel");
  const { path, closing } = await statementPdf("statement.pdf");
  await give(page, path);
  await status(page).filter({ hasText: "Every balance adds up" }).waitFor();
  await expect(page.locator("[data-loaded]")).toContainText("120 transactions");
  const shown = closing.toLocaleString("en-IN", { minimumFractionDigits: 2 });
  await expect(page.locator("[data-totals] b")).toHaveText(["10,000.00", "1,20,012.00", /./, shown]);
  const xlsx = await saved(page, () => page.click("[data-go]"));
  expect(xlsx.name).toBe("statement.xlsx");
  const sheet = new TextDecoder().decode(unzipSync(xlsx.bytes)["xl/worksheets/sheet1.xml"]);
  expect(sheet.match(/<row /g)).toHaveLength(121);
  expect(sheet).toContain("UPI-PAYMENT 3 SAMPLE SHOP");
  await page.selectOption("[data-as]", "csv");
  const csv = (await saved(page, () => page.click("[data-go]"))).bytes.toString().trim().split("\r\n");
  expect(csv[1]).toBe('2024-04-02,"UPI-PAYMENT 1","400001",10.25,,9989.75');
  expect(csv).toHaveLength(121);
  await page.selectOption("[data-as]", "tally");
  await page.click("[data-go]");
  await status(page).filter({ hasText: "Type both ledger names" }).waitFor();
  await page.fill("[data-bank]", "Sample Bank");
  const xml = await saved(page, () => page.click("[data-go]"));
  expect(xml.bytes.toString().match(/<VOUCHER /g)).toHaveLength(120);

  await give(page, (await statementPdf("wrong.pdf", 77)).path);
  await status(page).filter({ hasText: "so nothing was saved" }).waitFor();
  await expect(page.locator("[data-work]")).toBeHidden();
  await give(page, await pdf("other.pdf", 1));
  await status(page).filter({ hasText: /No table|scan/ }).waitFor();
});

test("compares a resume with a job advert", async ({ context }) => {
  const doc = await PDFDocument.create();
  const sheet = doc.addPage([595, 842]);
  ["Asha Rao", "asha@example.invalid  +91 98765 43210", "Work Experience", "Prepared GST returns and bank reconciliation in Tally Prime.", ...Array(14).fill("Kept daily books and paid suppliers on time for a small shop in Pune."), "Education", "B.Com", "Skills", "Excel, vendor management"].forEach((t, i) =>
    sheet.drawText(t, { x: 50, y: 780 - i * 18, size: 11 }),
  );
  const page = await open(context, "/tools/resume-checker");
  await give(page, save("asha.pdf", await doc.save()));
  await expect(page.locator("[data-loaded]").first()).toHaveText("asha.pdf");
  await page.click("[data-go]");
  await status(page).filter({ hasText: "Paste the job advert" }).waitFor();
  await page.fill("[data-advert]", "Accounts Executive. You will file GST and TDS returns, do bank reconciliation, and use Excel, Tally Prime and SAP every day.");
  await page.click("[data-go]");
  await expect(page.locator("[data-missing] li")).toHaveText(["TDS", "SAP"]);
  await expect(page.locator("[data-found]")).toContainText("bank reconciliation");
  await expect(page.locator('[data-facts] li[data-state="fix"]')).toHaveCount(0);

  const p = (text: string) => `<w:p><w:r><w:t>${text}</w:t></w:r></w:p>`;
  const part = (body: string) => utf8(`<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main"><w:body>${body}</w:body></w:document>`);
  const docx = zipSync({ "word/document.xml": part(["Ravi", "Experience", "Used SAP daily and filed TDS returns for a trading company.", "Skills", "Excel"].map(p).join("")), "word/header1.xml": part(p("ravi@example.invalid")) });
  await give(page, save("ravi.docx", docx));
  await expect(page.locator("[data-found]")).toContainText("SAP");
  await expect(page.locator("[data-facts]")).toContainText("only in the page header or footer");
  await expect(page.locator("[data-facts]")).toContainText("No plain heading was found for education");
});

test("turns a picture into a real SVG with clean colours", async ({ context }) => {
  const maker = await context.newPage();
  const png = await maker.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 300, height: 200 });
    const x = c.getContext("2d")!;
    x.fillStyle = "#fff";
    x.fillRect(0, 0, 300, 200);
    x.fillStyle = "#111";
    x.beginPath();
    x.arc(100, 100, 70, 0, 7);
    x.fill();
    x.fillStyle = "#fff";
    x.beginPath();
    x.arc(100, 100, 30, 0, 7);
    x.fill();
    x.fillStyle = "#e11d48";
    x.fillRect(190, 40, 80, 120);
    return c.toDataURL("image/png").split(",")[1];
  });
  await maker.close();
  const page = await open(context, "/tools/picture-to-svg");
  await give(page, save("logo.png", Buffer.from(png, "base64")));
  await status(page).filter({ hasText: "3 colours" }).waitFor();
  const svg = async () => (await saved(page, () => page.click("[data-go]"))).bytes.toString();
  const all = await svg();
  expect(all).toMatch(/^<svg xmlns="http:\/\/www.w3.org\/2000\/svg" width="300" height="200"/);
  expect([...all.matchAll(/fill="(#\w+)"/g)].map((m) => m[1]).sort()).toEqual(["#111111", "#e11d48", "#ffffff"]);
  expect(all).not.toContain("<image");
  // Without its background, the white ring's middle stays and the paper goes.
  const at = (x: number, y: number) =>
    page.locator("[data-result]").evaluate((img: HTMLImageElement, [x, y]) => {
      const c = Object.assign(document.createElement("canvas"), { width: 300, height: 200 });
      c.getContext("2d")!.drawImage(img, 0, 0, 300, 200);
      return [...c.getContext("2d")!.getImageData(x, y, 1, 1).data];
    }, [x, y]);
  await page.check("[data-clear]");
  await expect.poll(() => at(5, 5)).toEqual([0, 0, 0, 0]);
  expect(await at(100, 100)).toEqual([255, 255, 255, 255]);
  expect(await at(60, 100)).toEqual([17, 17, 17, 255]);
  expect(await at(230, 100)).toEqual([225, 29, 72, 255]);
  await page.selectOption("[data-colours]", "1");
  await status(page).filter({ hasText: "1 colour," }).waitFor();
  expect((await svg()).match(/<path/g)).toHaveLength(1);
});

/** A small Outlook file with a subject, sender and body. */
function msg() {
  const field = (id: string, text: string) => {
    const data = Buffer.from(text, "utf16le");
    return { name: `__substg1.0_${id}001F`, type: 2, binaryProvider: () => Uint8Array.from(data), length: data.length };
  };
  const props = Buffer.alloc(32);
  const fields = [{ name: "__properties_version1.0", type: 2, binaryProvider: () => Uint8Array.from(props), length: 32 }, field("001A", "IPM.Note"), field("0037", "Outlook quote"), field("0C1A", "Meera Shah"), field("5D01", "meera@example.invalid"), field("1000", "The quote is 4,500 rupees.")];
  return burn([{ name: "Root Entry", type: 5, length: 0, children: fields.map((_, i) => i + 1) }, ...fields]);
}

test("joins emails by date with their attachments, and never fetches what an email links to", async ({ context }) => {
  const attached = readFileSync(await pdf("invoice.pdf", 2)).toString("base64");
  const photo = (await picture(context, 400, 300)).toString("base64");
  const newer = [
    "From: Asha Rao <asha@example.invalid>",
    "To: Ravi <ravi@example.invalid>, sales@example.invalid",
    "Subject: =?UTF-8?B?" + Buffer.from("Invoice für March").toString("base64") + "?=",
    "Date: Tue, 05 Mar 2024 10:00:00 +0530",
    "MIME-Version: 1.0",
    'Content-Type: multipart/mixed; boundary="b"',
    "",
    "--b",
    "Content-Type: text/html; charset=utf-8",
    "",
    '<style>p{color:red}</style><p>Please find the <b>invoice</b>.</p><img src="https://tracker.example.invalid/open.gif"><table><tr><td>Total</td><td>900</td></tr></table>',
    "--b",
    'Content-Type: application/pdf; name="invoice.pdf"',
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="invoice.pdf"',
    "",
    attached.replace(/.{76}/g, "$&\r\n"),
    "--b",
    'Content-Type: image/jpeg; name="site.jpg"',
    "Content-Transfer-Encoding: base64",
    'Content-Disposition: attachment; filename="site.jpg"',
    "",
    photo.replace(/.{76}/g, "$&\r\n"),
    "--b",
    'Content-Type: application/msword; name="terms.doc"',
    'Content-Disposition: attachment; filename="terms.doc"',
    "",
    "words",
    "--b--",
  ].join("\r\n");
  const older = "From: ravi@example.invalid\r\nSubject: First email\r\nDate: Mon, 04 Mar 2024 09:00:00 +0530\r\n\r\nHello there";
  const page = await open(context, "/tools/email-to-pdf");
  await give(page, save("newer.eml", newer), save("quote.msg", msg()), save("older.eml", older));
  const out = await saved(page, () => page.click("[data-go]"));
  const pages = await read(out.bytes);
  expect(pages.map((p) => p.text.slice(0, 13))).toEqual(["First email F", "Invoice für M", "Page 1", "Page 2", "Outlook quote"]);
  expect(pages[1].text).toContain("Please find the invoice.");
  expect(pages[1].text).toContain("Total 900");
  expect(pages[1].text).not.toContain("color:red");
  expect(pages[1].images).toBe(1);
  expect(pages[4].text).toContain("Meera Shah <meera@example.invalid>");
  expect(pages[4].text).toContain("The quote is 4,500 rupees.");
  await expect(status(page)).toContainText("not added as pages: terms.doc");
  await page.selectOption("[data-mode]", "each");
  const zip = await saved(page, () => page.click("[data-go]"));
  expect(Object.keys(unzipSync(zip.bytes))).toEqual(["older.pdf", "newer.pdf", "quote.pdf"]);
  await give(page, save("bad.eml", "just words"));
  await page.click("[data-go]");
  await status(page).filter({ hasText: "bad.eml could not be read as an email" }).waitFor();
});

/** Where blue ink sits on the shown page, as fractions. */
const inkBox = (page: Page) =>
  page.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>("[data-page]")!;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let [l, t, r, b] = [1e9, 1e9, -1, -1];
    for (let y = 0; y < c.height; y++)
      for (let x = 0; x < c.width; x++) {
        const i = (y * c.width + x) * 4;
        if (d[i] < 90 && d[i + 2] > d[i] + 30) [l, t, r, b] = [Math.min(l, x), Math.min(t, y), Math.max(r, x), Math.max(b, y)];
      }
    return [l / c.width, t / c.height, r / c.width, b / c.height];
  });

for (const turn of [0, 90, 180, 270]) {
  test(`signature lands where it was placed on a page turned ${turn}°`, async ({ context }) => {
    const file = await pdf(`t${turn}.pdf`, 2, (doc) => {
      doc.getPage(1).setRotation(degrees(turn));
      doc.getPage(1).setCropBox(30, 50, 220, 300);
    });
    const page = await open(context, "/tools/sign-pdf");
    await give(page, file);
    await page.click("[data-next]");
    await page.getByText("Page 2 of 2").waitFor();
    // Hovering waits until the page has stopped scrolling, so the box is where the drawing will land.
    await page.locator("[data-pad]").hover();
    const box = (await page.locator("[data-pad]").boundingBox())!;
    await page.mouse.move(box.x + 30, box.y + 80);
    await page.mouse.down();
    await page.mouse.move(box.x + 150, box.y + 20, { steps: 5 });
    await page.mouse.move(box.x + 220, box.y + 90, { steps: 5 });
    await page.mouse.up();
    await page.locator('[data-shown="2"]').waitFor();
    await page.click("[data-add]");
    const placed = page.locator(".placed");
    const at = (await placed.boundingBox())!;
    await page.mouse.move(at.x + at.width / 2, at.y + at.height / 2);
    await page.mouse.down();
    await page.mouse.move(at.x - 80, at.y - 100, { steps: 4 });
    await page.mouse.up();
    const want = await page.evaluate(() => {
      const s = document.querySelector<HTMLCanvasElement>("[data-page]")!.getBoundingClientRect();
      const p = document.querySelector(".placed img")!.getBoundingClientRect();
      return [(p.left - s.left) / s.width, (p.top - s.top) / s.height, (p.right - s.left) / s.width, (p.bottom - s.top) / s.height];
    });
    const out = await saved(page, () => page.click("[data-go]"));
    await give(page, save(`signed${turn}.pdf`, out.bytes));
    await page.locator('[data-shown="1"]').waitFor();
    await page.click("[data-next]");
    await page.locator('[data-shown="2"]').waitFor();
    const got = await inkBox(page);
    got.forEach((v, i) => expect(Math.abs(v - want[i]) < 0.015, `want ${want}, got ${got}`).toBe(true));
  });
}

test("typed and photographed signatures can be placed", async ({ context }) => {
  const page = await open(context, "/tools/sign-pdf");
  await give(page, await pdf("doc.pdf", 1));
  await page.getByLabel("Type", { exact: true }).check();
  await page.fill("[data-name]", "Asha Rao");
  await page.click("[data-add]");
  await page.getByLabel("Photo", { exact: true }).check();
  await page.setInputFiles("[data-photo]", save("photo.jpg", await signaturePhoto(await context.newPage())));
  await page.click("[data-add]");
  await page.locator(".placed").nth(1).waitFor();
  await page.keyboard.press("Delete");
  expect(await page.locator(".placed").count()).toBe(1);
});

test("a file chosen on the home page goes along to the tool the visitor picks", async ({ page }) => {
  await page.goto("/");
  await page.setInputFiles(".counter input", await pdf("lease.pdf", 3));
  await expect(page.getByText("lease.pdf")).toBeVisible();
  await page.getByRole("button", { name: /Take out some pages/ }).click();
  await expect(page).toHaveURL(/\/tools\/split-pdf$/);
  await expect(page.getByText("lease.pdf: 3 pages")).toBeVisible();
});

/** Fixed sizes and single exams have their own pages but stay off the home page. */
const shown = tools.filter((t) => !parentOf(t));
const hosts = (links: Locator) => links.evaluateAll((all) => all.map((a) => new URL((a as HTMLAnchorElement).href).hostname));

test("the home page has every tool but the fixed sizes and single exams, and a card for each app", async ({ page }) => {
  await page.goto("/");
  const listed = await page.locator(".tool-links a").evaluateAll((all) => all.map((a) => a.getAttribute("href")));
  expect(listed.map((path) => path!.split("/").at(-1)).sort()).toEqual(shown.map((t) => t.slug).sort());
  const xml = await (await page.request.get("/sitemap.xml")).text();
  for (const path of listed) expect(xml).toContain(`${path}</loc>`);
  expect(await hosts(page.locator(".app-cards .app-poster-cta"))).toEqual(["works.wonderapps.biz", "waysofwise.com", ...["home", "creator", "ark", "id"].map((h) => `${h}.wonderapps.biz`)]);
  const adverts = await hosts(page.locator(".feature-strip-link"));
  const promoted = adverts.filter((h) => h === "works.wonderapps.biz" || h === "waysofwise.com");
  expect(promoted.length, "WonderWorks and The Ways of the Wise get most adverts").toBeGreaterThan(adverts.length / 2);
  expect(adverts).not.toContain("id.wonderapps.biz");
  const lines = await page.locator(".feature-strip-link").allInnerTexts();
  expect(new Set(lines).size, "no advert twice").toBe(lines.length);
});

test("links to the apps are plain addresses that still say where the visitor came from", async ({ page }) => {
  for (const path of ["/", "/tools/merge-pdf", "/portfolio", "/startups/wonderark"]) {
    await page.goto(path);
    const links = await page.locator("a[href^='http']").evaluateAll((all) =>
      (all as HTMLAnchorElement[])
        .filter((a) => /^((home|works|creator|ark|id)\.wonderapps\.biz|waysofwise\.com)$/.test(new URL(a.href).hostname))
        .map((a) => ({ href: a.href, rel: a.rel })),
    );
    if (path !== "/portfolio") expect(links.length).toBeGreaterThan(0);
    for (const { href, rel } of links) {
      expect(new URL(href).search).toBe("");
      expect(rel).toBe("noopener");
    }
  }
});

test("the categories are pills with a scroll bar on a phone, and our own adverts aren't named like outside ones", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  const bar = page.locator(".ribbon-bar");
  await expect(bar).toHaveAttribute("data-on");
  const at = () => bar.evaluate((e) => parseFloat(getComputedStyle(e).getPropertyValue("--at")));
  expect(await at()).toBe(0);
  await page.locator(".ribbon ul").evaluate((e) => e.scrollTo({ left: e.scrollWidth }));
  await expect.poll(at).toBeGreaterThan(5);
  // Names on the public ad-blocking lists: a visitor's blocker would hide our own links.
  await expect(page.locator(".feature-strip").first()).toBeVisible();
  for (const path of ["/", "/tools/merge-pdf"]) {
    await page.goto(path);
    await expect(page.locator(".ad-strip, .app-ad, .ad-cta, [aria-label^='Advert']")).toHaveCount(0);
  }
});

test("one quiet support line on the home page and each tool page, outside the tool, and nowhere else", async ({ page }) => {
  const link = page.locator("a[href*='razorpay.com']");
  for (const path of ["/", "/tools/merge-pdf"]) {
    await page.goto(path);
    await expect(link).toHaveCount(1);
    await expect(link).toHaveAccessibleName("Support us");
    await expect(link).toHaveAttribute("href", "https://pages.razorpay.com/sample-support");
    await expect(page.locator(".tool a[href*='razorpay.com']")).toHaveCount(0);
  }
  for (const path of ["/portfolio", "/startups/wonderworks", "/contact"]) {
    await page.goto(path);
    await expect(link).toHaveCount(0);
  }
});

test("an app's social handles show wherever the app does, only for channels that aren't off", async ({ page }) => {
  const works = ["https://www.youtube.com/sample-wonderworks", "https://www.instagram.com/sample-wonderworks"];
  const ark = ["https://www.youtube.com/sample-wonderark"];
  const channels = "a[href*='youtube.com'], a[href*='instagram.com']";
  const hrefs = (within: string) => page.locator(within).locator(channels).evaluateAll((all) => (all as HTMLAnchorElement[]).map((a) => a.href));
  const appOf = "[aria-label='WonderWorks, an app by WonderApps']";

  await page.goto("/");
  expect(await hrefs(".app-cards")).toEqual([...works, ...ark]);
  const strips = page.locator(`.feature-strip${appOf}`);
  expect(await strips.count()).toBeGreaterThan(0);
  for (const strip of await strips.all()) await expect(strip.locator(channels)).toHaveCount(2);
  await expect(strips.first().locator(channels).first()).toHaveAccessibleName("WonderWorks on YouTube: @sample-wonderworks");

  await page.goto("/tools/photo-resizer");
  expect(await hrefs(`.app-poster${appOf}`)).toEqual(works);
  await page.goto("/portfolio");
  expect(await hrefs("#wonderworks")).toEqual(works);
  expect(await hrefs("#wonderark")).toEqual(ark);
  await page.goto("/startups/wonderworks");
  expect(await hrefs("article")).toEqual(works);

  for (const path of ["/", "/tools/merge-pdf", "/portfolio"]) {
    await page.goto(path);
    expect((await hrefs("footer")).sort()).toEqual([...works, ...ark].sort());
    await expect(page.locator("a[href*='sample-wonderid'], a[href*='sample-wondercreator']")).toHaveCount(0);
    // WonderApps has no account of its own yet (`site.accounts`).
    await expect(page.locator("a[href*='reddit.com']")).toHaveCount(0);
  }
});

test("the category ribbon jumps on the home page and leads back from a tool", async ({ page }) => {
  await page.goto("/");
  const ribbon = page.getByRole("navigation", { name: "Tool categories" });
  const title = (name: string) => page.getByRole("heading", { level: 2, name, exact: true });
  for (const name of await ribbon.getByRole("link").allInnerTexts()) {
    await page.evaluate(() => window.scrollTo(0, 0));
    // A search hides the categories; choosing one brings them back.
    await page.getByRole("searchbox").fill("sign");
    await ribbon.getByRole("link", { name, exact: true }).click();
    await expect(title(name)).toBeInViewport();
  }
  await page.goto("/tools/merge-pdf");
  await expect(ribbon.locator("[aria-current]")).toHaveText("PDF");
  await ribbon.getByRole("link", { name: "Forms and signatures" }).click();
  await expect(title("Forms and signatures")).toBeInViewport();
});

test("the search box finds a tool from everyday words, and what is typed goes nowhere", async ({ page }) => {
  await page.goto("/");
  const names = page.locator(".tool-links b");
  const box = page.getByRole("searchbox", { name: "Search the tools" });
  await box.fill("join pdf");
  await expect(names.first()).toHaveText("Merge PDF");
  await box.fill("pdf to powerpoint");
  await expect(page.getByText("No exact match. These are the closest:")).toBeVisible();
  expect(await names.count()).toBeGreaterThan(0);
  await box.fill("");
  await expect(names).toHaveCount(shown.length);
  const asked: string[] = [];
  page.on("request", (r) => asked.push(r.url()));
  await box.fill("reduce photo size");
  await box.press("Enter");
  await expect(page).toHaveURL(/\/tools\/compress-image$/);
  expect(asked.filter((u) => /reduce/.test(u))).toEqual([]);
});

test("each tool page has one ad, and none is for WonderID", async ({ page }) => {
  const seen = new Set<string>();
  const xml = await (await page.request.get("/sitemap.xml")).text();
  const listed = [...xml.matchAll(/<loc>([^<]+)/g)].map((m) => new URL(m[1]).pathname).filter((p) => p.startsWith("/tools/"));
  for (const path of listed) {
    await page.goto(path);
    const [host, ...more] = await hosts(page.locator("aside.app-poster .app-poster-cta"));
    expect(more, path).toEqual([]);
    seen.add(host);
  }
  expect([...seen].sort()).toEqual(["ark.wonderapps.biz", "creator.wonderapps.biz", "home.wonderapps.biz", "waysofwise.com", "works.wonderapps.biz"]);
});

test("nothing about a file is kept, as the page promises", async ({ context }) => {
  const page = await open(context, "/tools/split-pdf");
  await expect(page.getByText("Your files stay on your device.", { exact: true })).toBeVisible();
  await give(page, await pdf("secret-lease.pdf", 2));
  await expect(page.getByText("secret-lease.pdf: 2 pages")).toBeVisible();
  await page.fill("[data-pages]", "2");
  await saved(page, () => page.click("[data-go]"));
  const kept = await page.evaluate(async () => ({
    storage: JSON.stringify([{ ...localStorage }, { ...sessionStorage }]),
    databases: (await indexedDB.databases()).length,
    caches: (await caches.keys()).length,
    cookies: document.cookie,
  }));
  expect(kept.storage).not.toContain("secret-lease");
  expect(kept).toMatchObject({ databases: 0, caches: 0, cookies: "" });
  await page.reload();
  await expect(page.getByText("secret-lease.pdf")).toHaveCount(0);
});

test("links to sections of the old home page reach the archived one", async ({ page }) => {
  await page.goto("/#founder");
  await expect(page).toHaveURL(/\/portfolio#founder$/);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  await expect(page.locator(".back-to-main:visible")).toHaveCount(0);
  await page.goto("/startups/wonderark");
  await expect(page.locator("button.back-to-main:visible")).toHaveCount(2);
  await page.goto("/tools");
  await expect(page).toHaveURL(/\/#tools$/);
});

test("every tool has its own title and description, short enough for a search result", async ({ request }) => {
  const xml = await (await request.get("/sitemap.xml")).text();
  const paths = [...xml.matchAll(/<loc>([^<]+)/g)].map((m) => new URL(m[1]).pathname).filter((p) => p.startsWith("/tools/"));
  expect(paths).toHaveLength(tools.length);
  const seen = new Set<string>();
  for (const path of paths) {
    const html = await (await request.get(path)).text();
    const title = /<title>([^<]+)/.exec(html)![1].replace(" · WonderApps", "");
    const description = /name="description" content="([^"]+)/.exec(html)![1];
    expect(title.length <= 65 && description.length <= 160, path).toBe(true);
    expect(seen.has(title) || seen.has(description), path).toBe(false);
    seen.add(title).add(description);
  }
});

/** Answers for the file host with a stand-in model, in the same two parts: whatever is red is the subject. */
async function fineModel(context: BrowserContext) {
  const model = readFileSync("e2e/fixtures/cutout/fine.onnx");
  const asked: string[] = [];
  await context.route(`${FILES_HOST}/**`, (route) => {
    const path = new URL(route.request().url()).pathname;
    asked.push(path);
    const body = path.endsWith(".part1") ? model.subarray(0, 100) : model.subarray(100);
    return route.fulfill({ body, contentType: "application/octet-stream", headers: { "access-control-allow-origin": "*" } });
  });
  return asked;
}
/** A red ball before a grey wall, 1200 by 900. */
async function ballPhoto(maker: Page) {
  const jpg = await maker.evaluate(() => {
    const c = Object.assign(document.createElement("canvas"), { width: 1200, height: 900 });
    const x = c.getContext("2d")!;
    const wall = x.createLinearGradient(0, 0, 0, 900);
    wall.addColorStop(0, "#b9c4cc");
    wall.addColorStop(1, "#7d8a92");
    x.fillStyle = wall;
    x.fillRect(0, 0, 1200, 900);
    const ball = x.createRadialGradient(540, 380, 20, 600, 450, 220);
    ball.addColorStop(0, "#ff9a8a");
    ball.addColorStop(1, "#b0150f");
    x.fillStyle = ball;
    x.beginPath();
    x.arc(600, 450, 220, 0, 7);
    x.fill();
    return c.toDataURL("image/jpeg", 0.95).split(",")[1];
  });
  return Buffer.from(jpg, "base64");
}

test("removes a background, takes fixes with the brush, and saves at full size", async ({ context }) => {
  const asked = await fineModel(context);
  const maker = await context.newPage();
  const page = await open(context, "/tools/remove-background");
  await expect(page.locator(".tool")).toContainText("from our separate file host");
  await give(page, save("ball.jpg", await ballPhoto(maker)));
  await status(page).filter({ hasText: "Done, 1200 × 900" }).waitFor({ timeout: 30_000 });
  const at = async (bytes: Buffer, type: string, points: number[][]) =>
    maker.evaluate(
      async ([data, type, points]) => {
        const image = await createImageBitmap(new Blob([Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0))], { type: type as string }));
        const x = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d")!;
        x.drawImage(image, 0, 0);
        return { size: [image.width, image.height], px: (points as number[][]).map(([a, b]) => [...x.getImageData(a, b, 1, 1).data]) };
      },
      [bytes.toString("base64"), type, points] as const,
    );
  const png = await saved(page, () => page.click("[data-go]"));
  expect(png.name).toBe("ball-no-background.png");
  const cut = await at(png.bytes, "image/png", [[600, 450], [440, 450], [600, 280], [30, 30], [340, 450], [1100, 800]]);
  expect(cut.size).toEqual([1200, 900]);
  expect(cut.px.map((p) => p[3])).toEqual([255, 255, 255, 0, 0, 0]);

  // Rub out the middle, bring a corner back, then undo the corner. White behind it all.
  const view = page.locator("[data-result]");
  const dab = async (x: number, y: number) => {
    const box = (await view.boundingBox())!;
    await view.click({ position: { x: box.width * x, y: box.height * y } });
  };
  await page.getByRole("radio", { name: "Brush", exact: true }).check();
  await dab(0.5, 0.5);
  await page.getByRole("radio", { name: "Bring back" }).check();
  await dab(0.1, 0.1);
  await dab(0.9, 0.9);
  await page.click("[data-undo]");
  await page.getByRole("radio", { name: "Background", exact: true }).check();
  await page.getByRole("radio", { name: "White" }).check();
  const white = await saved(page, () => page.click("[data-go]"));
  expect(white.name).toBe("ball-no-background.jpg");
  const { px } = await at(white.bytes, "image/jpeg", [[600, 450], [120, 90], [1080, 810], [600, 280]]);
  expect(px[2]).toEqual([255, 255, 255, 255]);
  expect(px[0]).toEqual([255, 255, 255, 255]);
  expect(px[1][0]).toBeLessThan(215);
  expect(px[3][1]).toBeLessThan(120);
  // Downloaded once, however often the picture is changed.
  await page.getByRole("radio", { name: "Cut-out", exact: true }).check();
  await page.getByRole("radio", { name: "Main subject" }).check();
  await status(page).filter({ hasText: "Done, 1200 × 900" }).waitFor();
  expect(asked.sort()).toEqual(["/cutout/1/fine.part1", "/cutout/1/fine.part2"]);
});

for (const [name, screen, shape] of [
  ["a tall photo on a phone", { width: 390, height: 690 }, [1260, 2800]],
  ["a wide photo on a small phone", { width: 360, height: 600 }, [1600, 900]],
  ["a tall photo on a computer", { width: 1280, height: 720 }, [1260, 2800]],
] as const)
  test(`fits the whole picture and its choices on one screen: ${name}`, async ({ context }) => {
    await fineModel(context);
    const page = await open(context, "/tools/remove-background");
    await page.setViewportSize(screen);
    await give(page, save("photo.jpg", await picture(context, shape[0], shape[1])));
    await status(page).filter({ hasText: /./ }).waitFor({ timeout: 30_000 });
    for (const part of ["Cut-out", "Background", "Brush"]) {
      await page.getByRole("radio", { name: part, exact: true }).check();
      for (const seen of ["[data-result]", "[data-sections]", "[data-section]:not([hidden])", "[data-go]"]) await expect(page.locator(seen), `${part}, ${seen}`).toBeInViewport({ ratio: 1 });
      const box = (await page.locator("[data-result]").boundingBox())!;
      expect(box.width / box.height).toBeCloseTo(shape[0] / shape[1], 1);
      expect(box.y).toBeGreaterThanOrEqual(await page.evaluate(() => (scrollY ? document.querySelector("header")!.getBoundingClientRect().bottom : 0)));
    }
    await expect(page.locator("[data-undo]")).toBeInViewport({ ratio: 1 });
    expect(await page.evaluate(() => document.documentElement.scrollWidth - innerWidth)).toBeLessThanOrEqual(0);
  });

test("the simple cut-out stays when the finer one can’t be downloaded, and the next picture tries again", async ({ context }) => {
  let up = false;
  const model = readFileSync("e2e/fixtures/cutout/fine.onnx");
  await context.route(`${FILES_HOST}/**`, (route) => {
    const headers = { "access-control-allow-origin": "*" };
    // Only the first half arrives: half a model must never be used.
    if (route.request().url().endsWith(".part1")) return route.fulfill({ body: model.subarray(0, 100), headers });
    return up ? route.fulfill({ body: model.subarray(100), headers }) : route.fulfill({ status: 204, headers });
  });
  const photo = save("ball.jpg", await ballPhoto(await context.newPage()));
  const page = await open(context, "/tools/remove-background");
  await give(page, photo);
  await status(page).filter({ hasText: "The finer cut-out could not load" }).waitFor({ timeout: 30_000 });
  await saved(page, () => page.click("[data-go]"));
  up = true;
  await give(page, photo);
  await expect(status(page)).toHaveText(/^Done, 1200 × 900 pixels/, { timeout: 30_000 });
  await expect(status(page)).not.toContainText("simple one");
});

test("makes QR codes a scanner reads, also with a logo and in Hindi", async ({ context }) => {
  const page = await open(context, "/tools/qr-code-generator");
  const scan = async (file: { bytes: Buffer }) => {
    const [data, width, height] = await page.evaluate(async (base64) => {
      const image = await createImageBitmap(new Blob([Uint8Array.from(atob(base64), (c) => c.charCodeAt(0))]));
      const x = Object.assign(document.createElement("canvas"), { width: 400, height: 400 }).getContext("2d")!;
      x.drawImage(image, 0, 0, 400, 400);
      return [[...x.getImageData(0, 0, 400, 400).data], image.width, image.height] as const;
    }, file.bytes.toString("base64"));
    expect(width).toBe(height);
    expect(width).toBeGreaterThan(1500);
    return Buffer.from(jsQR(Uint8ClampedArray.from(data), 400, 400)!.binaryData).toString("utf8");
  };
  await expect(page.locator("[data-go]")).toBeDisabled();
  await page.fill("[data-field=link]", "wonderapps.biz/tools");
  const link = await saved(page, () => page.click("[data-go]"));
  expect(link.name).toBe("qr-wonderapps-biz.png");
  expect(await scan(link)).toBe("https://wonderapps.biz/tools");
  const svg = (await saved(page, () => page.click("[data-svg]"))).bytes.toString();
  expect(svg).toMatch(/^<svg .*<path fill="#000000" d="M4 4h7v1h-7z/);

  await page.setInputFiles("[data-logo]", save("logo.jpg", await picture(context, 300, 200)));
  await expect(page.locator("[data-no-logo]")).toBeVisible();
  await page.selectOption("[data-kind]", "text");
  await page.fill("[data-field=text]", "नमस्ते, स्वागत है");
  expect(await scan(await saved(page, () => page.click("[data-go]")))).toBe("नमस्ते, स्वागत है");
  await page.selectOption("[data-kind]", "upi");
  await page.fill("[data-field=upi]", "9876543210");
  await page.locator("[data-field=upi]").blur();
  await expect(status(page)).toHaveText(/looks like name@bank/);
  await expect(page.locator("[data-go]")).toBeDisabled();
  await page.fill("[data-field=upi]", "shop@okbank");
  expect(await scan(await saved(page, () => page.click("[data-go]")))).toBe("upi://pay?pa=shop@okbank&pn=shop&cu=INR");
});

test("fills in a form's own boxes and writes anywhere on a turned page", async ({ context }) => {
  const made = await PDFDocument.create();
  const first = made.addPage([400, 500]);
  const form = made.getForm();
  form.createTextField("person.name").addToPage(first, { x: 50, y: 400, width: 200, height: 22 });
  form.createCheckBox("agree").addToPage(first, { x: 50, y: 350, width: 16, height: 16 });
  const plan = form.createRadioGroup("plan");
  plan.addOptionToPage("Small", first, { x: 50, y: 300, width: 16, height: 16 });
  plan.addOptionToPage("Large", first, { x: 90, y: 300, width: 16, height: 16 });
  const city = form.createDropdown("city");
  city.addOptions(["Pune", "Delhi"]);
  city.addToPage(first, { x: 50, y: 250, width: 120, height: 20 });
  made.addPage([400, 500]).setRotation(degrees(90));
  const page = await open(context, "/tools/fill-pdf-form");
  await give(page, save("form.pdf", await made.save()));
  await page.getByLabel("name", { exact: true }).fill("Asha Rao");
  await page.getByLabel("agree").check();
  await page.getByLabel("plan").nth(1).check();
  await page.getByLabel("city").selectOption("Delhi");
  await page.click("[data-next]");
  await expect(page.locator("[data-page]")).toHaveAttribute("data-shown", "2");
  const tap = async (x: number, y: number) => {
    const box = (await page.locator("[data-page]").boundingBox())!;
    await page.locator("[data-page]").click({ position: { x: box.width * x, y: box.height * y } });
  };
  await tap(0.2, 0.25);
  await page.getByLabel("Text on the page").fill("Room 12");
  await tap(0.7, 0.7); // Only leaves the box.
  await expect(page.getByLabel("Text on the page")).toHaveCount(1);
  await page.check("input[value=tick]");
  await tap(0.6, 0.5);
  await page.check("input[value=text]");
  await tap(0.2, 0.8);
  await tap(0.5, 0.8);
  await expect(page.getByLabel("Text on the page")).toHaveCount(1);
  // Boxes keep their answers when the page is turned back.
  await page.click("[data-prev]");
  await expect(page.getByLabel("name", { exact: true })).toHaveValue("Asha Rao");

  await page.uncheck("[data-lock]");
  const open_ = await PDFDocument.load((await saved(page, () => page.click("[data-go]"))).bytes);
  expect(open_.getForm().getTextField("person.name").getText()).toBe("Asha Rao");
  expect(open_.getForm().getCheckBox("agree").isChecked()).toBe(true);
  expect(open_.getForm().getRadioGroup("plan").getSelected()).toBe("Large");
  expect(open_.getForm().getDropdown("city").getSelected()).toEqual(["Delhi"]);

  await page.check("[data-lock]");
  const locked = await saved(page, () => page.click("[data-go]"));
  expect(locked.name).toBe("form-filled.pdf");
  expect((await PDFDocument.load(locked.bytes)).getForm().getFields()).toHaveLength(0);
  const shown = await getDocument({ data: new Uint8Array(locked.bytes) }).promise;
  const words = async (n: number) => (await (await shown.getPage(n)).getTextContent()).items.flatMap((i) => ("str" in i && i.str.trim() ? [i] : []));
  expect((await words(1)).map((w) => w.str)).toEqual(expect.arrayContaining(["Asha Rao", "Delhi"]));
  const [room] = await words(2);
  expect(room.str).toBe("Room 12");
  // Where it was tapped, as the turned page is seen.
  const [x, y] = (await shown.getPage(2)).getViewport({ scale: 1 }).convertToViewportPoint(room.transform[4], room.transform[5]);
  expect(Math.abs(x - 0.2 * 500)).toBeLessThan(3);
  expect(Math.abs(y - 0.25 * 400)).toBeLessThan(8);
});

test("reads the words in a photo, a scan and a table, and saves them as Word and Excel", async ({ context }) => {
  test.slow();
  const maker = await context.newPage();
  await maker.setViewportSize({ width: 800, height: 420 });
  const shot = async (html: string) => {
    await maker.setContent(`<body style="margin:0;padding:40px;background:#e4e0d8;font:24px/1.6 sans-serif">${html}`);
    return maker.screenshot({ type: "jpeg", quality: 85 });
  };
  const letter = await shot("<p>The water supply will be closed on Saturday morning.<p>Please call the office on 0120 555 0134.");
  const rows = [["Item", "Qty", "Amount"], ["Basmati rice", "2", "1,280.00"], ["Toor dal", "3", "496.50"]];
  const bill = await shot(`<table width="600">${rows.map((r) => `<tr>${r.map((c) => `<td>${c}`).join("")}`).join("")}</table>`);

  const page = await open(context, "/tools/image-to-word-excel");
  const text = page.locator("[data-text]");
  const read = async (...files: string[]) => {
    await give(page, ...files);
    await expect(status(page)).toHaveText(/^Found/, { timeout: 60_000 });
  };
  await read(save("letter.jpg", letter));
  await expect(text).toHaveValue("The water supply will be closed on Saturday morning.\n\nPlease call the office on 0120 555 0134.");
  // What the visitor corrects is what gets saved.
  await text.fill("The office is closed.\n\nItem\tQty\nRice\t2");
  const word = await saved(page, () => page.getByRole("button", { name: "Save Word" }).click());
  expect(word.name).toBe("letter-text.docx");
  const body = new TextDecoder().decode(unzipSync(word.bytes)["word/document.xml"]);
  expect(body).toContain("The office is closed.");
  expect(body.match(/<w:tc>/g)).toHaveLength(4);

  await page.selectOption("[data-layout]", "table");
  await read(save("bill.jpg", bill));
  await expect(text).toHaveValue(rows.map((r) => r.join("\t")).join("\n"));
  const excel = await saved(page, () => page.getByRole("button", { name: "Save Excel" }).click());
  expect(new TextDecoder().decode(unzipSync(excel.bytes)["xl/worksheets/sheet1.xml"])).toContain("<v>1280</v>");

  // One page with real text, one that is only a picture.
  const doc = await PDFDocument.create();
  doc.addPage([400, 300]).drawText("Typed page with real words in it", { x: 30, y: 200, size: 14 });
  doc.addPage([800, 420]).drawImage(await doc.embedJpg(letter), { x: 0, y: 0, width: 800, height: 420 });
  await page.selectOption("[data-layout]", "text");
  await read(save("both.pdf", await doc.save()));
  await expect(text).toHaveValue(/^Typed page with real words in it\n\nThe water supply will be closed[^]*0120 555 0134\.$/);

  await page.selectOption("[data-lang]", "eng+hin");
  await read(save("hindi.jpg", await shot("<p>कृपया सभी नल बंद रखें।")));
  await expect(text).toHaveValue(/नल बंद रखें।/);
  await maker.close();
});

test("a blurry photo comes out sharper, at its own size or twice that", async ({ context }) => {
  test.slow();
  const maker = await context.newPage();
  await maker.setViewportSize({ width: 320, height: 200 });
  await maker.setContent('<body style="margin:0;background:#9bb"><div style="filter:blur(2.5px);font:800 64px sans-serif;padding:30px;color:#421">Hello<br>there</div>');
  const blurry = await maker.screenshot({ type: "jpeg", quality: 90 });
  /** The steepest steps between neighbours: high when edges are crisp. */
  const crisp = (bytes: Buffer) =>
    maker.evaluate(async (data) => {
      const image = await createImageBitmap(await (await fetch(`data:image/jpeg;base64,${data}`)).blob());
      const x = Object.assign(document.createElement("canvas"), { width: image.width, height: image.height }).getContext("2d")!;
      x.drawImage(image, 0, 0);
      const { data: p } = x.getImageData(0, 0, image.width, image.height);
      const steps = Array.from({ length: p.length / 4 - 1 }, (_, i) => Math.abs(p[i * 4] - p[i * 4 + 4])).sort((a, b) => b - a);
      return steps[Math.round(steps.length / 100)];
    }, bytes.toString("base64"));

  const page = await open(context, "/tools/sharpen-blurry-photo");
  await give(page, save("soft.jpg", blurry));
  await expect(status(page)).toHaveText(/^Done, 320 × 200/, { timeout: 90_000 });
  const same = await saved(page, () => page.click("[data-go]"));
  expect(same.name).toBe("soft-sharp.jpg");
  expect(jpegSize(same.bytes)).toEqual([320, 200]);
  expect(await crisp(same.bytes)).toBeGreaterThan((await crisp(blurry)) * 1.5);
  await page.selectOption("[data-size]", "2");
  expect(jpegSize((await saved(page, () => page.click("[data-go]"))).bytes)).toEqual([640, 400]);
  await maker.close();
});

test("writes down a recording, with times, and saves it", async ({ context }) => {
  const asked: string[] = [];
  await context.route(`${FILES_HOST}/**`, (route) => {
    const name = new URL(route.request().url()).pathname.replace(/^\/speech-\d+\//, "");
    asked.push(name);
    return route.fulfill({ path: join("e2e/fixtures/speech", name), headers: { "access-control-allow-origin": "*" } });
  });
  // Five seconds of a hum, as a WAV file. The stand-in for the model hears "Good morning everyone." every two.
  const hum = Buffer.alloc(44 + 5 * 16000 * 2);
  hum.write("RIFF");
  hum.writeUInt32LE(hum.length - 8, 4);
  hum.write("WAVEfmt ", 8);
  [16, 1 | (1 << 16), 16000, 32000, 2 | (16 << 16)].forEach((v, i) => hum.writeUInt32LE(v, 16 + i * 4));
  hum.write("data", 36);
  hum.writeUInt32LE(hum.length - 44, 40);
  for (let i = 0; i < 5 * 16000; i++) hum.writeInt16LE(Math.round(9000 * Math.sin(i / 6)), 44 + i * 2);

  const page = await open(context, "/tools/audio-to-text");
  const text = page.locator("[data-text]");
  await give(page, save("meeting.wav", hum));
  await expect(status(page)).toHaveText(/^Done/, { timeout: 60_000 });
  await expect(text).toHaveValue("Good morning everyone. Good morning everyone. Good morning everyone.");
  await page.selectOption("[data-layout]", "times");
  await expect(text).toHaveValue("[0:00] Good morning everyone.\n[0:02] Good morning everyone.\n[0:04] Good morning everyone.");
  await text.fill("Good evening.");
  const word = await saved(page, () => page.getByRole("button", { name: "Save Word" }).click());
  expect(word.name).toBe("meeting-text.docx");
  expect(new TextDecoder().decode(unzipSync(word.bytes)["word/document.xml"])).toContain("Good evening.");
  expect(asked.sort()).toEqual(["decoder-1.bin", "decoder-2.bin", "encoder.bin", "list.json", "words.json"]);

  await give(page, save("broken.mp3", "not a recording"));
  await expect(status(page)).toHaveText(/could not be opened/);
});

test("every tool answers a broken file in plain words", async ({ context }) => {
  test.slow();
  for (const tool of tools) {
    const page = await open(context, `/tools/${tool.slug}`);
    const drop = page.locator("[data-drop] input");
    if (await drop.count()) {
      const kinds = (await drop.getAttribute("accept")) ?? "";
      const ending = [".zip", ".eml", ".pdf"].find((e) => kinds.includes(e)) ?? ".jpg";
      const broken = save(`broken${ending}`, ending === ".zip" ? "PK\x03\x04 cut short" : "not what it says it is");
      await give(page, ...(tool.slug === "merge-pdf" ? [await pdf("whole.pdf", 1), broken] : [broken]));
      // A password form opens before the file does.
      if (tool.slug === "remove-pdf-password") await page.fill("[data-password]", "x");
      const go = page.locator("[data-go]:visible:enabled");
      if (!(await status(page).textContent()) && (await go.count())) await go.click();
      await expect(page.locator(".tool").getByText(/broken\.\w+ (could not be|is damaged)/), tool.slug).toBeVisible({ timeout: 15_000 });
      await expect(page.locator("[data-busy]"), tool.slug).toBeHidden();
    }
    await page.close();
  }
});

test("a picture already under the limit is left as it is", async ({ context }) => {
  const page = await open(context, "/tools/compress-image");
  const small = await picture(context, 120, 90, "image/png");
  await give(page, save("small.png", small));
  const out = await saved(page, () => page.getByRole("button", { name: "Download small.png" }).click());
  expect(out.name).toBe("small.png");
  expect(out.bytes.equals(small)).toBe(true);
});

test("a size that can’t be made is refused, not changed without a word", async ({ context }) => {
  const photo = save("face.jpg", await picture(context, 600, 800));
  for (const [path, tries, answer] of [
    ["/tools/photo-resizer", ["", "0", "99999"], "width from 16 to 4,000 pixels"],
    ["/tools/passport-photo-sheet", ["", "0", "500"], "width from 10 to 300 mm"],
  ] as const) {
    const page = await open(context, path);
    await give(page, photo);
    await status(page).filter({ hasText: "Drag the picture" }).waitFor();
    for (const width of tries) {
      await page.fill("[data-width]", width);
      await page.click("[data-go]");
      await status(page).filter({ hasText: answer }).waitFor();
    }
    await page.fill("[data-width]", "35");
    await saved(page, () => page.click("[data-go]"));
  }
});

test("says what is wrong with a PDF that was cut short or locked against changes", async ({ context }) => {
  const locked = await pdf("rules.pdf", 1, (d) => d.encrypt({ userPassword: "", ownerPassword: "owner" }));
  const page = await open(context, "/tools/split-pdf");
  const whole = readFileSync(await pdf("whole.pdf", 3));
  await give(page, save("cut.pdf", whole.subarray(0, whole.length / 2)));
  await status(page).filter({ hasText: "cut.pdf is cut short" }).waitFor();
  await give(page, locked);
  await status(page).filter({ hasText: "opens without a password, but its maker locked it against changes" }).waitFor();
  const unlock = await open(context, "/tools/remove-pdf-password");
  await give(unlock, locked);
  await unlock.fill("[data-password]", "guess");
  await unlock.click("[data-go]");
  await status(unlock).filter({ hasText: "Only the password they set for that lock removes it" }).waitFor();
});

test("reads a page that lies on its side, and says when a picture has no clear text", async ({ context }) => {
  test.slow();
  const maker = await context.newPage();
  const words = "The water supply will be closed on Saturday morning.";
  await maker.setViewportSize({ width: 420, height: 800 });
  await maker.setContent(`<body style="margin:0;background:#fff"><p style="position:absolute;transform-origin:0 0;transform:translate(300px,40px) rotate(90deg);width:720px;margin:0;font:24px/1.6 sans-serif">${words}<br>Please call the office on 0120 555 0134.`);
  const side = await maker.screenshot({ type: "jpeg", quality: 85 });
  const page = await open(context, "/tools/image-to-word-excel");
  await give(page, save("side.jpg", side));
  await expect(page.locator("[data-text]")).toHaveValue(new RegExp(words), { timeout: 60_000 });
  await give(page, save("dots.jpg", await picture(context, 500, 400)));
  await expect(status(page)).toHaveText(/no text that is clear enough|No text was found/, { timeout: 60_000 });
});

test("shows only a progress bar until the picture is ready", async ({ context }) => {
  const model = readFileSync("e2e/fixtures/cutout/fine.onnx");
  let arrive = () => {};
  const held = new Promise<void>((done) => (arrive = done));
  let asked = () => {};
  const reached = new Promise<void>((done) => (asked = done));
  await context.route(`${FILES_HOST}/**`, async (route) => {
    asked();
    await held;
    const body = route.request().url().endsWith(".part1") ? model.subarray(0, 100) : model.subarray(100);
    await route.fulfill({ body, headers: { "access-control-allow-origin": "*" } });
  });
  const page = await open(context, "/tools/remove-background");
  await give(page, save("ball.jpg", await ballPhoto(await context.newPage())));
  await reached;
  await expect(page.getByRole("progressbar")).toBeInViewport();
  // The length isn't known yet, so no percentage is claimed.
  await expect(page.getByRole("progressbar")).not.toHaveAttribute("aria-valuenow");
  // The page follows right under the bar, with no empty space.
  expect((await page.locator(".tool").boundingBox())!.height).toBe((await page.locator("[data-busy]").boundingBox())!.height);
  for (const part of ["[data-drop]", "[data-result]", "[data-go]", "[data-sections]", "[data-status]"]) await expect(page.locator(part)).toBeHidden();
  arrive();
  await status(page).filter({ hasText: "Done, 1200 × 900" }).waitFor({ timeout: 30_000 });
  await expect(page.locator("[data-busy]")).toBeHidden();
  await expect(page.locator("[data-result]")).toBeVisible();
  await expect(page.locator("[data-go]")).toBeEnabled();
});

test("counts through several files and shows them all at the end", async ({ context }) => {
  const page = await open(context, "/tools/compress-image");
  await page.evaluate(() => {
    const seen: string[] = ((window as unknown as { seen: string[] }).seen = []);
    const bar = document.querySelector("[role=progressbar]")!;
    new MutationObserver(() => {
      const now = `${bar.getAttribute("aria-valuenow")}% ${document.querySelectorAll("[data-list] li").length}`;
      if (seen.at(-1) !== now) seen.push(now);
    }).observe(bar, { attributes: true });
  });
  const photo = await picture(context, 900, 900);
  await give(page, save("1.jpg", photo), save("2.jpg", photo), save("3.jpg", photo), save("4.jpg", photo));
  await status(page).filter({ hasText: "4 images are ready" }).waitFor();
  expect(await page.evaluate(() => (window as unknown as { seen: string[] }).seen)).toEqual(["0% 0", "25% 0", "50% 0", "75% 0"]);
  await expect(page.locator("[data-list] .save:enabled")).toHaveCount(4);
  await expect(page.locator("[data-zip]")).toBeEnabled();
});

test("brings the finished result into sight on a phone", async ({ context }) => {
  const maker = await context.newPage();
  await maker.setViewportSize({ width: 800, height: 300 });
  await maker.setContent(`<body style="background:#fff;font:24px/1.6 sans-serif">The water supply will be closed on Saturday morning.`);
  const letter = await maker.screenshot({ type: "jpeg", quality: 85 });
  const page = await open(context, "/tools/image-to-word-excel");
  await page.setViewportSize({ width: 390, height: 640 });
  await give(page, save("letter.jpg", letter));
  await status(page).filter({ hasText: /^Found/ }).waitFor({ timeout: 60_000 });
  await expect(page.locator("[data-word]")).toBeInViewport({ ratio: 1 });
});

test("keeps the page where it was when a setting under the result is changed", async ({ context }) => {
  const page = await open(context, "/tools/picture-to-svg");
  await page.setViewportSize({ width: 390, height: 640 });
  await give(page, save("1.jpg", await picture(context, 600, 1200)));
  await status(page).filter({ hasText: "colour" }).waitFor();
  const colours = page.locator("[data-colours]");
  await colours.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(200);
  const bar = page.evaluate(() => new Promise<boolean>((done) => {
    const busy = document.querySelector("[data-busy]")!;
    new MutationObserver(() => requestAnimationFrame(() => {
      const { top, bottom } = busy.getBoundingClientRect();
      if (bottom > top) done(top >= 0 && bottom <= innerHeight);
    })).observe(busy, { attributes: true });
  }));
  await colours.selectOption("4");
  expect(await bar).toBe(true);
  await status(page).filter({ hasText: "colour" }).waitFor();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(before);
});

test("gives the keyboard its place back after the work", async ({ context }) => {
  const page = await open(context, "/tools/compress-image");
  await give(page, save("1.jpg", await picture(context, 900, 900)));
  await status(page).filter({ hasText: "Done" }).waitFor();
  await page.locator("[data-target]").fill("40");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("button", { name: "Download 1-40kb.jpg" })).toBeVisible();
  await expect(page.locator("[data-target]")).toBeFocused();
});

test.describe("on a poor connection", () => {
  /** Holds or drops the scripts that arrive once the page itself has started. */
  const later = async (context: BrowserContext, act: (route: Route) => Promise<void>) => {
    const page = await context.newPage();
    let started = false;
    await context.route("**/_next/static/**/*.js", (route) => (started ? act(route) : route.continue()));
    // The tool's own script is asked for after the page's scripts have run.
    await page.addInitScript(() => addEventListener("DOMContentLoaded", () => void fetch("/started")));
    await context.route("**/started", (route) => {
      started = true;
      return route.fulfill({ body: "" });
    });
    await page.goto("/tools/compress-image", { waitUntil: "commit" });
    return page;
  };

  test("a file picked before the tool is there shows the bar, and is worked on", async ({ context }) => {
    const photo = save("1.jpg", await picture(context, 600, 600));
    let arrive = () => {};
    const held = new Promise<void>((done) => (arrive = done));
    const page = await later(context, async (route) => {
      await held;
      await route.continue();
    });
    await page.waitForTimeout(1000);
    await expect(page.locator(".tool")).not.toHaveAttribute("data-ready");
    await give(page, photo);
    await expect(page.getByRole("progressbar")).toBeVisible();
    arrive();
    await status(page).filter({ hasText: "Done" }).waitFor();
  });

  test.describe(() => {
    test.use({ expected: /Failed to load|ERR_FAILED/ });
    test("a tool that never arrives says so", async ({ context }) => {
      const photo = save("1.jpg", await picture(context, 600, 600));
      const page = await later(context, (route) => route.abort());
      await give(page, photo);
      await expect(status(page)).toHaveText("This tool could not load. Check your connection, then refresh the page.");
      await expect(page.locator("[data-drop]")).toBeVisible();
      await expect(page.getByRole("progressbar")).toBeHidden();
    });
  });
});
