import { compressTo } from "./image";
import { baseName, download, downloadZip, el, onFiles, run, say, size, UserError } from "./ui";

export function mountCompress(root: HTMLElement) {
  const target = el<HTMLInputElement>(root, "[data-target]");
  const list = el(root, "[data-list]");
  const all = el(root, "[data-all]");
  const zip = el<HTMLButtonElement>(root, "[data-zip]");
  let files: File[] = [];
  let done: { name: string; blob: Blob }[] = [];
  let urls: string[] = [];
  let turn = 0;

  async function compressAll() {
    const mine = ++turn;
    urls.forEach((u) => URL.revokeObjectURL(u));
    [done, urls] = [[], []];
    list.replaceChildren();
    all.hidden = true;
    const kb = Number(target.value);
    if (!files.length) return;
    if (!(kb >= 3)) return say(root, "Enter a size limit of 3 KB or more.", "error");
    for (const [i, file] of files.entries()) {
      say(root, files.length > 1 ? `Compressing ${i + 1} of ${files.length}…` : "Compressing…");
      const row = document.createElement("li");
      const text = document.createElement("span");
      text.className = "file";
      const title = document.createElement("b");
      title.textContent = file.name;
      const note = document.createElement("small");
      text.append(title, note);
      try {
        const result = await compressTo(file, kb * 1000);
        if (mine !== turn) return;
        const name = result.unchanged ? file.name : `${baseName(file.name)}-${kb}kb.jpg`;
        const img = document.createElement("img");
        img.src = URL.createObjectURL(result.blob);
        img.alt = "";
        urls.push(img.src);
        note.textContent = result.unchanged
          ? `Already ${size(file.size)}, so it was left unchanged`
          : `${size(file.size)} → ${size(result.blob.size)}, ${result.width} × ${result.height} pixels`;
        const save = document.createElement("button");
        save.type = "button";
        save.className = "save";
        save.textContent = "Download";
        save.setAttribute("aria-label", `Download ${name}`);
        save.addEventListener("click", () => download(result.blob, name));
        done.push({ name, blob: result.blob });
        row.append(img, text, save);
      } catch (error) {
        if (mine !== turn) return;
        if (!(error instanceof UserError)) console.error(error);
        note.textContent = error instanceof UserError ? error.message : "This image could not be compressed.";
        note.className = "bad";
        row.append(text);
      }
      list.append(row);
    }
    all.hidden = done.length < 2;
    say(root, done.length ? `Done. ${done.length === 1 ? "Your image is" : `${done.length} images are`} ready to download.` : "");
  }

  onFiles(root, (picked) => {
    files = picked;
    compressAll();
  });
  target.addEventListener("change", compressAll);
  zip.addEventListener("click", () => run(root, zip, () => downloadZip(done, "compressed-images.zip")));
}
