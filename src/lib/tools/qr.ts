import qrcode from "qrcode-generator";
import { countTool } from "@/lib/usage/client";
import { canvasOf, decode, toBlob } from "./image";
import { contrast, qrText, type QrKind } from "./qr-text";
import { baseName, download, el, run, say, UserError } from "./ui";

/** The empty edge scanners need, in squares. */
const EDGE = 4;
/** How much of the code's width a logo covers. The code repairs up to 30% of its squares. */
const LOGO = 0.22;

type Code = { count: number; dark: (row: number, column: number) => boolean };

function encode(text: string, logo: boolean): Code {
  // 0 picks the smallest code the words fit in.
  const code = qrcode(0, logo ? "H" : "M");
  // One character per byte, so every script goes in as UTF-8.
  code.addData(String.fromCharCode(...new TextEncoder().encode(text)), "Byte");
  try {
    code.make();
  } catch {
    throw new UserError("That is too long for a QR code. Shorten it, or put the words on a page and use its link.");
  }
  return { count: code.getModuleCount(), dark: (r, c) => code.isDark(r, c) };
}

/** One path for all dark squares: neighbours in a row become one bar, so no hairlines show between them. */
function shape({ count, dark }: Code) {
  let path = "";
  for (let r = 0; r < count; r++)
    for (let c = 0; c < count; c++) {
      if (!dark(r, c)) continue;
      const from = c;
      while (c + 1 < count && dark(r, c + 1)) c++;
      path += `M${from + EDGE} ${r + EDGE}h${c - from + 1}v1h-${c - from + 1}z`;
    }
  return path;
}

export function mountQr(root: HTMLElement) {
  const kind = el<HTMLSelectElement>(root, "[data-kind]");
  const view = el<HTMLCanvasElement>(root, "[data-result]");
  const ink = el<HTMLInputElement>(root, "[data-ink]");
  const paper = el<HTMLInputElement>(root, "[data-paper]");
  const logoFile = el<HTMLInputElement>(root, "[data-logo]");
  const noLogo = el<HTMLButtonElement>(root, "[data-no-logo]");
  const png = el<HTMLButtonElement>(root, "[data-go]");
  const svg = el<HTMLButtonElement>(root, "[data-svg]");
  let code: Code | null = null;
  let logo: HTMLCanvasElement | null = null;

  const chosen = () => kind.value as QrKind;
  const values = () => Object.fromEntries([...root.querySelectorAll<HTMLInputElement>("[data-field]")].map((i) => [i.dataset.field!, i.value]));

  const paint = (canvas: HTMLCanvasElement, code: Code, side: number) => {
    // Whole pixels for each square keep the edges sharp.
    const step = Math.max(1, Math.round(side / (code.count + EDGE * 2)));
    canvas.width = canvas.height = step * (code.count + EDGE * 2);
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = paper.value;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = ink.value;
    ctx.setTransform(step, 0, 0, step, 0, 0);
    ctx.fill(new Path2D(shape(code)));
    if (!logo) return;
    const { x, size } = logoBox(code);
    ctx.fillStyle = paper.value;
    ctx.fillRect(x - 0.5, x - 0.5, size + 1, size + 1);
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(logo, x, x, size, size);
  };
  const logoBox = ({ count }: Code) => {
    const size = count * LOGO;
    return { size, x: EDGE + (count - size) / 2 };
  };

  const draw = (quiet = false) => {
    code = null;
    try {
      code = encode(qrText(chosen(), values()), Boolean(logo));
      paint(view, code, 640);
      const { ratio, darkOnLight } = contrast(ink.value, paper.value);
      if (ratio < 3 || !darkOnLight) say(root, "Many phones can’t read these colours. Use a dark code on a light background.", "error");
      else say(root, "Your code is ready. Try it with your phone’s camera before you print it.");
    } catch (error) {
      if (!(error instanceof UserError)) throw error;
      say(root, quiet ? "" : error.message, "error");
    }
    view.hidden = !code;
    png.disabled = svg.disabled = !code;
  };

  const fields = () => {
    root.querySelectorAll<HTMLElement>("[data-for]").forEach((box) => (box.hidden = box.dataset.for !== chosen()));
    draw(true);
  };
  kind.addEventListener("change", fields);
  root.querySelectorAll("[data-field]").forEach((i) => {
    i.addEventListener("input", () => draw(true));
    i.addEventListener("change", () => draw());
  });
  [ink, paper].forEach((i) => i.addEventListener("input", () => draw(true)));
  logoFile.addEventListener("change", () =>
    run(root, null, async () => {
      const file = logoFile.files?.[0];
      if (!file) return;
      const image = await decode(file);
      const fit = 400 / Math.max(image.width, image.height);
      const { canvas, ctx } = canvasOf(400, 400);
      ctx.drawImage(image, (400 - image.width * fit) / 2, (400 - image.height * fit) / 2, image.width * fit, image.height * fit);
      image.close();
      logo = canvas;
      noLogo.hidden = false;
      countTool("file");
      draw(true);
    }),
  );
  noLogo.addEventListener("click", () => {
    logo = null;
    logoFile.value = "";
    noLogo.hidden = true;
    draw(true);
  });

  const name = () => {
    const from = values();
    const first = { link: from.link?.replace(/^https?:\/\/(www\.)?/, "").split(/[/?#]/)[0], text: "text", wifi: "wifi", upi: "upi", whatsapp: "whatsapp", contact: from.name, email: "email" }[chosen()];
    return baseName(`qr-${(first || "code").trim().replace(/[^\p{L}\p{N}]+/gu, "-").slice(0, 40)}`);
  };
  png.addEventListener("click", () =>
    run(root, png, async () => {
      if (!code) return;
      const { canvas } = canvasOf(1, 1);
      paint(canvas, code, 2000);
      download(await toBlob(canvas, "image/png"), `${name()}.png`);
    }),
  );
  svg.addEventListener("click", () =>
    run(root, svg, async () => {
      if (!code) return;
      const side = code.count + EDGE * 2;
      const { x, size } = logoBox(code);
      const picture = logo
        ? `<rect x="${x - 0.5}" y="${x - 0.5}" width="${size + 1}" height="${size + 1}" fill="${paper.value}"/><image x="${x}" y="${x}" width="${size}" height="${size}" href="${logo.toDataURL("image/png")}"/>`
        : "";
      const file = `<svg xmlns="http://www.w3.org/2000/svg" width="1000" height="1000" viewBox="0 0 ${side} ${side}"><rect width="${side}" height="${side}" fill="${paper.value}"/><path fill="${ink.value}" d="${shape(code)}"/>${picture}</svg>`;
      download(new Blob([file], { type: "image/svg+xml" }), `${name()}.svg`);
    }),
  );
  fields();
}
