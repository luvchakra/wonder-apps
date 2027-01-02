import { IMAGE_TYPES, MAX_IMAGE } from "@/lib/plans/schema";

export const toBase64 = (b: Blob) =>
  new Promise<string>((done, failed) => {
    const r = new FileReader();
    r.onload = () => done(String(r.result).split(",")[1]);
    r.onerror = failed;
    r.readAsDataURL(b);
  });

/** The picture as it is when it is small enough, otherwise redrawn smaller. Null when it isn't a picture the browser can read. */
export async function toImage(f: File) {
  let blob: Blob = f;
  if (f.size > MAX_IMAGE || !(IMAGE_TYPES as readonly string[]).includes(f.type)) {
    const pic = await createImageBitmap(f).catch(() => null);
    if (!pic) return null;
    for (const longest of [2400, 1600, 1000]) {
      const by = Math.min(1, longest / Math.max(pic.width, pic.height));
      const canvas = Object.assign(document.createElement("canvas"), { width: Math.round(pic.width * by), height: Math.round(pic.height * by) });
      canvas.getContext("2d")!.drawImage(pic, 0, 0, canvas.width, canvas.height);
      blob = (await new Promise<Blob | null>((r) => canvas.toBlob(r, "image/jpeg", 0.85))) ?? blob;
      if (blob.size <= MAX_IMAGE) break;
    }
    if (blob.size > MAX_IMAGE) return null;
  }
  return { name: (f.name || "screenshot").slice(0, 120), type: blob.type, data: await toBase64(blob) };
}
