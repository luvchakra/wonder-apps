import { UserError } from "./ui";

// iPhones refuse canvases above about 16.7 million pixels.
const MAX_PIXELS = 16_000_000;

export async function decode(file: Blob & { name?: string }): Promise<ImageBitmap> {
  try {
    return await createImageBitmap(file, { imageOrientation: "from-image" });
  } catch {
    const name = file.name ?? "This image";
    throw new UserError(
      /\.hei[cf]$/i.test(name)
        ? `This browser can’t open HEIC photos. Save ${name} as JPG first, or open this page in Safari.`
        : `${name} could not be opened as an image.`,
    );
  }
}

export function canvasOf(width: number, height: number) {
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(width));
  canvas.height = Math.max(1, Math.round(height));
  const ctx = canvas.getContext("2d", { willReadFrequently: false });
  if (!ctx) throw new UserError("This image is too large for your browser.");
  ctx.imageSmoothingQuality = "high";
  return { canvas, ctx };
}

/** Draws the image on white at the given scale. Large reductions go in halves to stay sharp. */
export function flat(image: ImageBitmap | HTMLCanvasElement, scale = 1) {
  const fit = Math.min(scale, Math.sqrt(MAX_PIXELS / (image.width * image.height)));
  const width = Math.max(1, Math.round(image.width * fit));
  const height = Math.max(1, Math.round(image.height * fit));
  let source: ImageBitmap | HTMLCanvasElement = image;
  while (source.width > width * 2 && source.height > height * 2 && source.width * source.height <= MAX_PIXELS * 4) {
    const half = canvasOf(source.width / 2, source.height / 2);
    half.ctx.drawImage(source, 0, 0, half.canvas.width, half.canvas.height);
    source = half.canvas;
  }
  const { canvas, ctx } = canvasOf(width, height);
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, width, height);
  ctx.drawImage(source, 0, 0, width, height);
  return canvas;
}

export function toBlob(canvas: HTMLCanvasElement, type = "image/jpeg", quality = 0.92) {
  return new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((b) => (b ? resolve(b) : reject(new UserError("This image is too large for your browser."))), type, quality),
  );
}

/** Highest JPG quality that fits in maxBytes, or null when even `floor` quality is too big. */
export async function bestQuality(canvas: HTMLCanvasElement, maxBytes: number, floor = 0.5) {
  const top = await toBlob(canvas, "image/jpeg", 0.95);
  if (top.size <= maxBytes) return top;
  let best = await toBlob(canvas, "image/jpeg", floor);
  if (best.size > maxBytes) return null;
  let low = floor;
  let high = 0.95;
  for (let i = 0; i < 6; i++) {
    const mid = (low + high) / 2;
    const attempt = await toBlob(canvas, "image/jpeg", mid);
    if (attempt.size <= maxBytes) [best, low] = [attempt, mid];
    else high = mid;
  }
  return best;
}

/** Fits an image under maxBytes, shrinking its dimensions only when quality alone is not enough. */
export async function compressTo(file: File, maxBytes: number) {
  const image = await decode(file);
  const { width, height } = image;
  try {
    // A picture already under the limit stays as it is: a JPG copy would lose quality and is often larger.
    if (/^image\/(jpeg|png|webp)$/.test(file.type) && file.size <= maxBytes) return { blob: file as Blob, width, height, unchanged: true };
    for (let scale = 1; Math.max(width, height) * scale >= 16; scale *= 0.85) {
      const canvas = flat(image, scale);
      const blob = await bestQuality(canvas, maxBytes);
      if (blob) return { blob, width: canvas.width, height: canvas.height, unchanged: false };
    }
  } finally {
    image.close();
  }
  throw new UserError(`${file.name} can’t be made that small. Try a higher limit.`);
}

const isJfif = (b: Uint8Array) => b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff && b[3] === 0xe0 && b[6] === 0x4a;

/** Marks a browser-made JPG as 300 dots per inch and adds comment padding until it reaches minBytes. */
export async function finishJpeg(blob: Blob, minBytes = 0) {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  if (!isJfif(bytes)) return blob;
  bytes.set([1, 300 >> 8, 300 & 255, 300 >> 8, 300 & 255], 13);
  const cut = 4 + (bytes[4] << 8) + bytes[5];
  return new Blob([bytes.slice(0, cut), ...comments(minBytes - bytes.length), bytes.slice(cut)], { type: "image/jpeg" });
}

/** True when a JPG is stored sideways and relies on an EXIF tag to be shown upright. */
export function needsTurning(bytes: Uint8Array) {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let at = 2;
  while (at + 10 < view.byteLength && view.getUint8(at) === 0xff) {
    const marker = view.getUint8(at + 1);
    if (marker === 0xda) return false;
    if (marker === 0xe1 && view.getUint32(at + 4) === 0x45786966) {
      const tiff = at + 10;
      if (tiff + 8 > view.byteLength) return false;
      const little = view.getUint16(tiff) === 0x4949;
      const dir = tiff + view.getUint32(tiff + 4, little);
      if (dir + 2 > view.byteLength) return false;
      const count = view.getUint16(dir, little);
      for (let i = 0; i < count; i++) {
        const entry = dir + 2 + i * 12;
        if (entry + 12 > view.byteLength) return false;
        if (view.getUint16(entry, little) === 0x0112) return view.getUint16(entry + 8, little) > 1;
      }
      return false;
    }
    at += 2 + view.getUint16(at + 2);
  }
  return false;
}

/**
 * Evens out the paper in a photo of ink on paper: divides by a blurred copy so shadows go,
 * then pushes near-white to white. With `clear`, the paper becomes transparent instead.
 */
export function whiten(source: HTMLCanvasElement, clear = false) {
  const { width, height } = source;
  const tiny = canvasOf(Math.min(24, width), Math.min(24, height));
  tiny.ctx.drawImage(flat(source, Math.min(1, 96 / Math.max(width, height))), 0, 0, tiny.canvas.width, tiny.canvas.height);
  const paper = canvasOf(width, height);
  paper.ctx.drawImage(tiny.canvas, 0, 0, width, height);
  const shade = paper.ctx.getImageData(0, 0, width, height).data;

  const out = canvasOf(width, height);
  out.ctx.drawImage(source, 0, 0);
  const picture = out.ctx.getImageData(0, 0, width, height);
  const px = picture.data;
  for (let i = 0; i < px.length; i += 4) {
    const light = (px[i] + px[i + 1] + px[i + 2]) / Math.max(1, shade[i] + shade[i + 1] + shade[i + 2]);
    // 0 = solid ink, 1 = paper
    const t = Math.min(1, Math.max(0, (light - 0.45) / 0.37));
    if (clear) {
      px[i + 3] = Math.round(255 * (1 - t));
      for (let c = 0; c < 3; c++) px[i + c] *= 0.7;
    } else {
      for (let c = 0; c < 3; c++) px[i + c] = px[i + c] * (1 - t) + 255 * t;
    }
  }
  out.ctx.putImageData(picture, 0, 0);
  return out.canvas;
}

/** Cuts away the empty border around whatever has been drawn. Returns null for a blank canvas. */
export function trim(canvas: HTMLCanvasElement) {
  const { width, height } = canvas;
  const px = canvas.getContext("2d")!.getImageData(0, 0, width, height).data;
  let [left, top, right, bottom] = [width, height, -1, -1];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++)
      if (px[(y * width + x) * 4 + 3] > 40) {
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
  if (right < 0) return null;
  const cut = canvasOf(right - left + 1, bottom - top + 1);
  cut.ctx.drawImage(canvas, -left, -top);
  return cut.canvas;
}

function crc32(bytes: Uint8Array) {
  let crc = -1;
  for (const byte of bytes) {
    crc ^= byte;
    for (let k = 0; k < 8; k++) crc = (crc >>> 1) ^ (crc & 1 ? 0xedb88320 : 0);
  }
  return ~crc >>> 0;
}

/** Makes a JPG or PNG at least minBytes long by adding a comment that no viewer shows. The picture is untouched. */
export function padImage(bytes: Uint8Array<ArrayBuffer>, minBytes: number): Blob {
  const missing = minBytes - bytes.length;
  if (bytes[0] === 0x89 && bytes[1] === 0x50) {
    // A text chunk straight after the header chunk, which is always 25 bytes long.
    const body = Math.max(missing - 12, 8);
    const chunk = new Uint8Array(body + 12).fill(0x20);
    const view = new DataView(chunk.buffer);
    view.setUint32(0, body);
    chunk.set(new TextEncoder().encode("tEXtComment\0"), 4);
    view.setUint32(body + 8, crc32(chunk.subarray(4, body + 8)));
    return new Blob([bytes.slice(0, 33), chunk, bytes.slice(33)], { type: "image/png" });
  }
  // After the JPG's own header segments, which some readers expect to come first.
  let cut = 2;
  while (cut + 4 < bytes.length && bytes[cut] === 0xff && (bytes[cut + 1] & 0xf0) === 0xe0) cut += 2 + (bytes[cut + 2] << 8) + bytes[cut + 3];
  return new Blob([bytes.slice(0, cut), ...comments(missing), bytes.slice(cut)], { type: "image/jpeg" });
}

/** Comment segments for a JPG, together at least `missing` bytes long. */
function comments(missing: number) {
  const parts: Uint8Array<ArrayBuffer>[] = [];
  while (missing > 0) {
    const body = Math.min(Math.max(missing - 4, 0), 65_533);
    const segment = new Uint8Array(body + 4).fill(0x20);
    segment.set([0xff, 0xfe, (body + 2) >> 8, (body + 2) & 255]);
    parts.push(segment);
    missing -= segment.length;
  }
  return parts;
}
