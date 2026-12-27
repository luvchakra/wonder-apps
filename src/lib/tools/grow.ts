import { decode, flat, padImage, toBlob } from "./image";
import { baseName, download, el, onFiles, run, say, size, UserError, working } from "./ui";

export function mountGrow(root: HTMLElement) {
  const form = el<HTMLFormElement>(root, "[data-work]");
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const target = el<HTMLInputElement>(root, "[data-target]");
  let file: File;

  onFiles(root, ([picked]) => {
    file = picked;
    el(root, "[data-loaded]").textContent = `${file.name} is ${size(file.size)}`;
    form.hidden = false;
    target.select();
    say(root, "");
  });
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run(root, go, async () => {
      const kb = Number(target.value);
      if (!(kb >= 1 && kb <= 20_000)) throw new UserError("Enter a size between 1 and 20,000 KB.");
      await working(root, "Making your picture…");
      const image = await decode(file);
      const { width, height } = image;
      let bytes = new Uint8Array(await file.arrayBuffer());
      let type = bytes[0] === 0x89 && bytes[1] === 0x50 ? "png" : "jpg";
      if (type === "jpg" && !(bytes[0] === 0xff && bytes[1] === 0xd8)) {
        bytes = new Uint8Array(await (await toBlob(flat(image), "image/jpeg", 0.95)).arrayBuffer());
        type = "jpg";
      }
      image.close();
      // Clears the size whether a site counts 1,000 or 1,024 bytes to a KB.
      const least = kb * 1024 + 100;
      if (bytes.length >= least) throw new UserError(`This picture is already ${size(bytes.length)}. To make it smaller, use the compress tool below.`);
      const blob = padImage(bytes, least);
      download(blob, `${baseName(file.name)}-${kb}kb.${type}`);
      say(root, `Saved: ${size(file.size)} → ${size(blob.size)}, still ${width} × ${height} pixels.`);
    });
  });
}
