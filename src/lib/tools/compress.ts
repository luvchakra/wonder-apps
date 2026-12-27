import { compressTo } from "./image";
import { baseName, download, downloadZip, el, onFiles, run, say, size, UserError, working } from "./ui";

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
    // Every row is there from the start, with its button grey until that file is ready.
    const rows = files.map((file) => {
      const row = document.createElement("li");
      const img = document.createElement("img");
      img.alt = "";
      img.style.visibility = "hidden";
      const text = document.createElement("span");
      text.className = "file";
      const title = document.createElement("b");
      title.textContent = file.name;
      const note = document.createElement("small");
      note.textContent = `${size(file.size)}, waiting`;
      text.append(title, note);
      const save = document.createElement("button");
      save.type = "button";
      save.className = "save";
      save.textContent = "Download";
      save.disabled = true;
      row.append(img, text, save);
      return { row, img, note, save };
    });
    list.replaceChildren(...rows.map(({ row }) => row));
    all.hidden = files.length < 2;
    zip.disabled = true;
    for (const [i, file] of files.entries()) {
      const { img, note, save } = rows[i];
      note.textContent = `${size(file.size)}, compressing…`;
      await working(root, files.length > 1 ? `Compressing ${i + 1} of ${files.length}…` : "Compressing…", files.length > 1 ? i / files.length : undefined);
      if (mine !== turn) return;
      try {
        const result = await compressTo(file, kb * 1000);
        if (mine !== turn) return;
        const name = result.unchanged ? file.name : `${baseName(file.name)}-${kb}kb.jpg`;
        img.src = URL.createObjectURL(result.blob);
        img.style.visibility = "";
        urls.push(img.src);
        note.textContent = result.unchanged
          ? `Already ${size(file.size)}, so it was left unchanged`
          : `${size(file.size)} → ${size(result.blob.size)}, ${result.width} × ${result.height} pixels`;
        save.setAttribute("aria-label", `Download ${name}`);
        save.addEventListener("click", () => download(result.blob, name));
        save.disabled = false;
        done.push({ name, blob: result.blob });
      } catch (error) {
        if (mine !== turn) return;
        if (!(error instanceof UserError)) console.error(error);
        note.textContent = error instanceof UserError ? error.message : "This image could not be compressed.";
        note.className = "bad";
        img.remove();
        save.remove();
      }
    }
    all.hidden = done.length < 2;
    zip.disabled = false;
    say(root, done.length ? `Done. ${done.length === 1 ? "Your image is" : `${done.length} images are`} ready to download.` : "");
  }

  onFiles(root, (picked) => {
    files = picked;
    compressAll();
  });
  target.addEventListener("change", compressAll);
  zip.addEventListener("click", () => 
    run(root, zip, async () => {
      await working(root, "Packing your images…");
      await downloadZip(done, "compressed-images.zip");
    }),
  );
}
