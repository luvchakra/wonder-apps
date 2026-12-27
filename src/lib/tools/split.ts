import { baseName, download, downloadZip, el, onFiles, run, say, size, working } from "./ui";

export function mountSplit(root: HTMLElement) {
  const form = el<HTMLFormElement>(root, "[data-work]");
  const go = el<HTMLButtonElement>(root, "[data-go]");
  let file: File;
  let total = 0;
  const mode = () => new FormData(form).get("mode");

  onFiles(root, ([picked]) =>
    run(root, go, async () => {
      await working(root, "Opening…");
      const { openPdf } = await import("./pdf");
      total = (await openPdf(picked)).getPageCount();
      file = picked;
      el(root, "[data-loaded]").textContent = `${file.name}: ${total} ${total === 1 ? "page" : "pages"}, ${size(file.size)}`;
      form.hidden = false;
      say(root, "");
    }),
  );
  form.addEventListener("change", () => (el(root, "[data-range]").hidden = mode() === "each"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run(root, go, async () => {
      const { extract, parsePages } = await import("./pdf");
      const name = baseName(file.name);
      if (mode() === "each") {
        await working(root, "Splitting your PDF…", 0);
        const blobs = await extract(
          file,
          Array.from({ length: total }, (_, i) => [i]),
          (part) => working(root, "Splitting your PDF…", part),
        );
        await working(root, "Packing the pages…");
        const digits = String(total).length;
        await downloadZip(
          blobs.map((blob, i) => ({ blob, name: `${name}-page-${String(i + 1).padStart(digits, "0")}.pdf` })),
          `${name}-pages.zip`,
        );
        say(root, `ZIP saved with ${total} ${total === 1 ? "PDF" : "PDFs"}.`);
      } else {
        const pages = parsePages(el<HTMLInputElement>(root, "[data-pages]").value, total);
        // One file is one step, so there is nothing to measure.
        const [blob] = await extract(file, [pages], () => working(root, "Splitting your PDF…"));
        download(blob, `${name}-pages.pdf`);
        say(root, `PDF saved: ${pages.length} ${pages.length === 1 ? "page" : "pages"}, ${size(blob.size)}.`);
      }
    });
  });
}
