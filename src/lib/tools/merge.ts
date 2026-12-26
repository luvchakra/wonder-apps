import { download, el, fileList, onFiles, run, say, size } from "./ui";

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
      say(root, "Merging…");
      const { merge, pdfBlob } = await import("./pdf");
      const doc = await merge(items.map((i) => i.file));
      const blob = await pdfBlob(doc);
      download(blob, "merged.pdf");
      say(root, `Merged PDF saved: ${doc.getPageCount()} pages, ${size(blob.size)}.`);
    }),
  );
}
