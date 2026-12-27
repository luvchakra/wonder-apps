import { download, el, fileList, onFiles, run, say, size, working } from "./ui";

export function mountMerge(root: HTMLElement) {
  const items: { file: File }[] = [];
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const draw = () => {
    fileList(el(root, "[data-list]"), items, draw);
    el(root, "[data-work]").hidden = !items.length;
    go.disabled = items.length < 2;
    say(root, items.length === 1 ? "Add at least one more PDF to merge." : "");
  };
  onFiles(root, (files) => {
    items.push(...files.map((file) => ({ file })));
    draw();
  });
  go.addEventListener("click", () =>
    run(root, go, async () => {
      await working(root, "Merging your PDFs…", 0);
      const { merge, pdfBlob } = await import("./pdf");
      const doc = await merge(items.map((i) => i.file), (part) => working(root, "Merging your PDFs…", part));
      await working(root, "Saving the merged PDF…");
      const blob = await pdfBlob(doc);
      download(blob, "merged.pdf");
      say(root, `Merged PDF saved: ${doc.getPageCount()} pages, ${size(blob.size)}.`);
    }),
  );
}
