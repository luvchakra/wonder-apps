import { countTool } from "@/lib/usage/client";
import { takeHeld } from "./handoff";

export function el<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/** An error whose message is written for the visitor. */
export class UserError extends Error {}

export function say(root: ParentNode, text: string, kind: "info" | "error" = "info") {
  const box = el(root, "[data-status]");
  box.textContent = text;
  box.dataset.kind = kind;
}

/** Runs one job at a time: disables the button, and turns any failure into a readable message. */
export async function run(root: ParentNode, button: HTMLButtonElement | null, job: () => Promise<void>) {
  if (button) button.disabled = true;
  try {
    await job();
  } catch (error) {
    if (!(error instanceof UserError)) console.error(error);
    say(root, error instanceof UserError ? error.message : "Something went wrong with this file. Try another copy of it, or a smaller one.", "error");
  } finally {
    if (button) button.disabled = false;
  }
}

/** File picker plus drag and drop anywhere on the tool. */
export function onFiles(root: HTMLElement, handle: (files: File[]) => void) {
  const input = el<HTMLInputElement>(root, "[data-drop] input[type=file]");
  const drop = el(root, "[data-drop]");
  const take = (list: FileList | File[] | null | undefined) => {
    const files = [...(list ?? [])];
    if (!files.length) return;
    countTool("file");
    handle(input.multiple ? files : files.slice(0, 1));
  };
  input.addEventListener("change", () => {
    take(input.files);
    input.value = "";
  });
  // Files brought from the home page, or picked here before this script had loaded.
  queueMicrotask(() => {
    const brought = takeHeld();
    take(input.files?.length ? [...input.files] : brought);
    input.value = "";
  });
  const isFiles = (e: DragEvent) => e.dataTransfer?.types.includes("Files");
  root.addEventListener("dragover", (e) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    drop.classList.add("over");
  });
  root.addEventListener("dragleave", (e) => {
    if (!root.contains(e.relatedTarget as Node | null)) drop.classList.remove("over");
  });
  root.addEventListener("drop", (e) => {
    if (!isFiles(e)) return;
    e.preventDefault();
    drop.classList.remove("over");
    take(e.dataTransfer?.files);
  });
}

export function size(bytes: number) {
  if (bytes < 1_000_000) return `${(bytes / 1000).toFixed(bytes < 100_000 ? 1 : 0)} KB`;
  return `${(bytes / 1_000_000).toFixed(1)} MB`;
}

export const baseName = (name: string) => name.replace(/\.[^.]+$/, "") || "file";

export function download(blob: Blob, name: string) {
  countTool("done");
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = name;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

export async function downloadZip(files: { name: string; blob: Blob }[], name: string) {
  const { zipSync } = await import("fflate");
  const entries: Record<string, Uint8Array> = {};
  for (const file of files) {
    let unique = file.name;
    for (let n = 2; unique in entries; n++) unique = file.name.replace(/(\.[^.]+)?$/, ` (${n})$1`);
    entries[unique] = new Uint8Array(await file.blob.arrayBuffer());
  }
  // JPG and PDF are already compressed, so just pack them.
  download(new Blob([zipSync(entries, { level: 0 }) as BlobPart], { type: "application/zip" }), name);
}

/** A reorderable list of files with move and remove buttons. */
export function fileList<T extends { file: File; note?: string; thumb?: string }>(list: HTMLElement, items: T[], changed: () => void) {
  const button = (label: string, icon: string, disabled: boolean, act: () => void) => {
    const b = document.createElement("button");
    b.type = "button";
    b.className = "icon";
    b.textContent = icon;
    b.setAttribute("aria-label", label);
    b.disabled = disabled;
    b.addEventListener("click", act);
    return b;
  };
  const move = (from: number, to: number) => {
    items.splice(to, 0, ...items.splice(from, 1));
    changed();
    const row = list.children[to];
    const same = row?.querySelectorAll<HTMLButtonElement>("button")[to < from ? 0 : 1];
    (same?.disabled ? row?.querySelector<HTMLButtonElement>("button:not(:disabled)") : same)?.focus();
  };
  list.replaceChildren(
    ...items.map((item, i) => {
      const row = document.createElement("li");
      if (item.thumb) {
        const img = document.createElement("img");
        img.src = item.thumb;
        img.alt = "";
        row.append(img);
      }
      const text = document.createElement("span");
      text.className = "file";
      const name = document.createElement("b");
      name.textContent = item.file.name;
      const note = document.createElement("small");
      note.textContent = item.note ?? size(item.file.size);
      text.append(name, note);
      row.append(
        text,
        button(`Move ${item.file.name} up`, "↑", i === 0, () => move(i, i - 1)),
        button(`Move ${item.file.name} down`, "↓", i === items.length - 1, () => move(i, i + 1)),
        button(`Remove ${item.file.name}`, "✕", false, () => {
          items.splice(i, 1);
          if (item.thumb) URL.revokeObjectURL(item.thumb);
          changed();
        }),
      );
      return row;
    }),
  );
}
