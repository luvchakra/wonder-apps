import { baseName, download, el, fileList, onFiles, run, say, size, working } from "./ui";

export function mountImagesToPdf(root: HTMLElement) {
  const items: { file: File; thumb: string }[] = [];
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const draw = () => {
    fileList(el(root, "[data-list]"), items, draw);
    el(root, "[data-work]").hidden = !items.length;
    say(root, "");
  };
  onFiles(root, (files) => {
    const images = files.filter((f) => f.type.startsWith("image/") || /\.hei[cf]$/i.test(f.name));
    items.push(...images.map((file) => ({ file, thumb: URL.createObjectURL(file) })));
    draw();
    if (images.length < files.length) say(root, "Files that aren’t images were left out.", "error");
  });
  go.addEventListener("click", () =>
    run(root, go, async () => {
      await working(root, "Creating your PDF…", 0);
      const { imagesToPdf, pdfBlob } = await import("./pdf");
      const paper = el<HTMLSelectElement>(root, "[data-paper]").value as "a4" | "letter" | "image";
      const files = items.map((i) => i.file);
      const margin = Number(el<HTMLSelectElement>(root, "[data-margin]").value);
      const doc = await imagesToPdf(files, paper, margin, (part) => working(root, "Creating your PDF…", part));
      await working(root, "Saving your PDF…");
      const blob = await pdfBlob(doc);
      download(blob, `${baseName(files[0].name)}.pdf`);
      say(root, `PDF saved: ${files.length} ${files.length === 1 ? "page" : "pages"}, ${size(blob.size)}.`);
    }),
  );
}
