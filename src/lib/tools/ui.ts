import { countTool } from "@/lib/usage/client";
import { takeHeld } from "./handoff";

export function el<T extends HTMLElement = HTMLElement>(root: ParentNode, selector: string): T {
  const found = root.querySelector<T>(selector);
  if (!found) throw new Error(`Missing element: ${selector}`);
  return found;
}

/** The site's header covers this much of the top of the screen, in pixels. */
const HEADER = 72;

/** An error whose message is written for the visitor. */
export class UserError extends Error {}

type State = { last: number; active: Set<number>; held: Set<HTMLButtonElement>; breath: number; focus: HTMLElement | null; place: { from: number; to: number } | null };
const states = new WeakMap<ParentNode, State>();
const stateOf = (root: ParentNode) => {
  let state = states.get(root);
  if (!state) states.set(root, (state = { last: 0, active: new Set(), held: new Set(), breath: 0, focus: null, place: null }));
  return state;
};

/**
 * Shows the progress bar and nothing else until the next `say`. `part` runs from 0 to 1 and must be measured; leave
 * it out and the bar only shows that work goes on. `note` is for a large one-time download, not for steps.
 * Await it before work that holds the page, so the bar is on screen first.
 */
export async function working(root: HTMLElement, part?: number, note = "") {
  const state = stateOf(root);
  keepFocus(root);
  const from = scrollY;
  root.toggleAttribute("data-working", true);
  const busy = el(root, "[data-busy]");
  const label = el(busy, "[data-busy-note]");
  if (label.textContent !== note) label.textContent = note;
  const bar = el(busy, "[role=progressbar]");
  const percent = part === undefined ? null : Math.min(99, Math.floor(Math.max(0, part) * 100));
  el(busy, "[data-busy-part]").textContent = percent === null ? "" : `${percent}%`;
  bar.toggleAttribute("data-unknown", percent === null);
  bar.style.setProperty("--part", String((percent ?? 0) / 100));
  if (percent === null) bar.removeAttribute("aria-valuenow");
  else bar.setAttribute("aria-valuenow", String(percent));

  const status = el(root, "[data-status]");
  status.textContent = "";
  status.dataset.kind = "info";
  for (const button of root.querySelectorAll<HTMLButtonElement>(":is(.go, .save):not([data-stop]):enabled")) {
    button.disabled = true;
    state.held.add(button);
  }
  busy.hidden = false;
  if (!state.place) {
    // The page gets shorter, so the bar may need bringing into sight.
    const { top, bottom } = busy.getBoundingClientRect();
    if (top < HEADER || bottom > innerHeight) busy.scrollIntoView({ block: "center", behavior: "instant" });
    state.place = { from, to: scrollY };
  }

  if (performance.now() - state.breath < 50) return;
  await new Promise((done) => setTimeout(done, 20));
  state.breath = performance.now();
}

/** What is hidden loses the keyboard's place, so it is remembered and given back. */
function keepFocus(root: HTMLElement) {
  const now = document.activeElement;
  if (now instanceof HTMLElement && root.contains(now) && !now.matches("[data-stop]")) stateOf(root).focus = now;
}
function giveFocus(root: HTMLElement) {
  const state = stateOf(root);
  if (!state.focus || state.focus.matches(":disabled")) return;
  if (document.activeElement === document.body || document.activeElement === state.focus) state.focus.focus({ preventScroll: true });
  state.focus = null;
}

function idle(root: HTMLElement) {
  const state = stateOf(root);
  const { held, place } = state;
  root.removeAttribute("data-working");
  el(root, "[data-busy]").hidden = true;
  held.forEach((button) => (button.disabled = false));
  held.clear();
  giveFocus(root);
  // Back to where the visitor was, unless they have scrolled since.
  if (place && Math.abs(scrollY - place.to) < 3) scrollTo({ top: place.from, behavior: "instant" });
  state.place = null;
}

/** Tells the visitor how it ended, and takes the progress bar away. */
export function say(root: HTMLElement, text: string, kind: "info" | "error" = "info") {
  if (kind === "error") countTool("failed");
  idle(root);
  const box = el(root, "[data-status]");
  box.textContent = text;
  box.dataset.kind = kind;
  // On a small screen the result can land below what is in sight.
  const ready = [...root.querySelectorAll(".ready :is(.go, .save), .fit")].find((part) => part.getClientRects().length);
  if (kind === "info" && ready && ready.getBoundingClientRect().bottom > innerHeight) box.scrollIntoView({ block: "start", behavior: "instant" });
}

/**
 * Runs a job: disables the button until it ends, and turns any failure into a readable message. A job that a
 * newer one has overtaken says nothing and gives its button back only when the newer one is done.
 */
export async function run(root: HTMLElement, button: HTMLButtonElement | null, job: () => Promise<void>) {
  const state = stateOf(root);
  const mine = ++state.last;
  const overtaken = () => [...state.active].some((other) => other > mine);
  state.active.add(mine);
  keepFocus(root);
  if (button) button.disabled = true;
  try {
    await job();
  } catch (error) {
    if (!(error instanceof UserError)) console.error(error);
    if (!overtaken()) say(root, error instanceof UserError ? error.message : "Something went wrong with this file. Try another copy of it, or a smaller one.", "error");
  } finally {
    state.active.delete(mine);
    if (overtaken()) {
      if (button) state.held.add(button);
    } else {
      idle(root);
      if (button) button.disabled = false;
      giveFocus(root);
    }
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
