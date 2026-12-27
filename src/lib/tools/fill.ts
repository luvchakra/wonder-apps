import type { Answer, Mark } from "./fill-save";
import { canvasOf } from "./image";
import { openForView, PageViewer } from "./pdf-view";
import { baseName, download, el, onFiles, run, say, size, UserError, working } from "./ui";

type Kind = "text" | "date" | "tick" | "cross";
/** x and y are the top left corner as parts of the page; size is the letter height in PDF points. */
type Item = { page: number; kind: Kind; text: string; x: number; y: number; size: number };
type Widget = {
  subtype: string;
  fieldType?: string;
  fieldName?: string;
  fieldValue?: unknown;
  rect: number[];
  readOnly?: boolean;
  hidden?: boolean;
  multiLine?: boolean;
  maxLen?: number;
  checkBox?: boolean;
  radioButton?: boolean;
  exportValue?: string;
  buttonValue?: string;
  options?: { exportValue: string; displayValue: string }[];
};

/** The strokes of a mark inside a square one letter high. */
const STROKES: Record<"tick" | "cross", [number, number][][]> = {
  tick: [[[0.12, 0.55], [0.4, 0.85], [0.9, 0.15]]],
  cross: [[[0.15, 0.15], [0.85, 0.85]], [[0.85, 0.15], [0.15, 0.85]]],
};

const probe = () => {
  const { ctx } = canvasOf(1, 1);
  ctx.font = "100px Helvetica, Arial, sans-serif";
  return ctx;
};
const today = () => new Date().toLocaleDateString("en-GB");

export function mountFill(root: HTMLElement) {
  const sheet = el(root, "[data-sheet]");
  const page = el<HTMLCanvasElement>(root, "[data-page]");
  const sizes = el<HTMLSelectElement>(root, "[data-size]");
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const zoom = el<HTMLButtonElement>(root, "[data-zoom]");
  const measure = probe();
  let file: File;
  let items: Item[] = [];
  let active: Item | null = null;
  const answers = new Map<string, Answer>();

  const viewer = new PageViewer(
    root,
    async () => {
      sheet.querySelectorAll(".placed, .answer").forEach((n) => n.remove());
      await drawForm();
      items.filter((i) => i.page === viewer.current).forEach(show);
    },
    true,
  );
  const kind = () => el<HTMLInputElement>(root, "input[name=add]:checked").value as Kind;
  /** Letter height as part of the page's width, so the page can be shown at any size. */
  const scaled = (points: number) => String(points / viewer.view.width);

  // ---- The form's own boxes
  async function drawForm() {
    const on = viewer.current;
    const { view } = viewer;
    const widgets = (await (await viewer.pdf!.getPage(on)).getAnnotations()) as Widget[];
    if (on !== viewer.current) return 0;
    let count = 0;
    for (const w of widgets) {
      const name = w.fieldName;
      if (w.subtype !== "Widget" || !name || w.hidden || !["Tx", "Btn", "Ch"].includes(w.fieldType ?? "")) continue;
      if (w.fieldType === "Btn" && !w.checkBox && !w.radioButton) continue;
      const [ax, ay] = view.convertToViewportPoint(w.rect[0], w.rect[1]);
      const [bx, by] = view.convertToViewportPoint(w.rect[2], w.rect[3]);
      const [left, top, width, height] = [Math.min(ax, bx), Math.min(ay, by), Math.abs(bx - ax), Math.abs(by - ay)];
      if (width < 2 || height < 2) continue;
      const letters = w.multiLine ? 10 : Math.min(12, height * 0.68);
      const at = (x: number, y: number) => view.convertToPdfPoint(x, y) as [number, number];
      const offset = w.multiLine ? 2 : Math.max(0, (height - letters * 1.2) / 2);
      const box = { from: at(left + 2, top + offset), to: at(left + width, top + offset), down: at(left + 2, top + offset + 10), size: letters };
      const set = (value: string) => answers.set(name, { name, value, page: on - 1, box });
      const was = answers.get(name)?.value ?? (typeof w.fieldValue === "string" ? w.fieldValue : Array.isArray(w.fieldValue) ? String(w.fieldValue[0] ?? "") : "");
      let control: HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;
      if (w.fieldType === "Btn") {
        const input = document.createElement("input");
        const state = (w.radioButton ? w.buttonValue : w.exportValue) ?? "Yes";
        input.type = w.radioButton ? "radio" : "checkbox";
        input.name = `form ${name}`;
        input.checked = was === state;
        input.addEventListener("change", () => {
          set(input.checked ? state : "Off");
          // Boxes that share a name are one question.
          if (!w.radioButton) sheet.querySelectorAll<HTMLInputElement>("input.answer[type=checkbox]").forEach((o) => o !== input && o.name === input.name && (o.checked = false));
        });
        control = input;
      } else if (w.fieldType === "Ch") {
        const select = document.createElement("select");
        select.append(new Option("", ""), ...(w.options ?? []).map((o) => new Option(o.displayValue, o.displayValue)));
        select.value = (w.options ?? []).find((o) => o.exportValue === was || o.displayValue === was)?.displayValue ?? "";
        select.addEventListener("change", () => set(select.value));
        control = select;
      } else {
        const input = document.createElement(w.multiLine ? "textarea" : "input");
        input.value = was.replace(/\r\n?/g, "\n");
        if (w.maxLen) input.maxLength = w.maxLen;
        input.addEventListener("input", () => set(input.value));
        control = input;
      }
      control.classList.add("answer");
      control.setAttribute("aria-label", name.split(".").pop()!);
      control.autocomplete = "off";
      control.disabled = Boolean(w.readOnly);
      control.style.cssText = `left:${(left / view.width) * 100}%;top:${(top / view.height) * 100}%;width:${(width / view.width) * 100}%;height:${(height / view.height) * 100}%;--letters:${scaled(letters)}`;
      sheet.append(control);
      count++;
    }
    return count;
  }

  // ---- What the visitor puts on the page
  function show(item: Item) {
    const marked = item.kind === "tick" || item.kind === "cross";
    const box = document.createElement("div");
    box.className = marked ? "placed" : "placed note";
    const tall = marked ? 1 : 1.2;
    const place = () => {
      const { width: w, height: h } = viewer.view;
      const wide = marked ? item.size : Math.max(item.size * 1.5, (measure.measureText(item.text).width / 100) * item.size + 2);
      item.x = Math.max(0, Math.min(item.x, 1 - Math.min(wide, item.size * 1.5) / w));
      item.y = Math.max(0, Math.min(item.y, 1 - (item.size * tall) / h));
      box.style.cssText = `left:${item.x * 100}%;top:${item.y * 100}%;width:${(wide / w) * 100}%;height:${((item.size * tall) / h) * 100}%;--letters:${scaled(item.size)}`;
    };
    const drop = () => {
      items = items.filter((i) => i !== item);
      if (active === item) active = null;
      box.remove();
    };
    const choose = () => {
      active = item;
      sizes.value = String(item.size);
      resize = place;
    };
    const handle = document.createElement("span");
    handle.className = "handle";
    if (marked) {
      box.tabIndex = 0;
      box.setAttribute("role", "group");
      box.setAttribute("aria-label", `${item.kind === "tick" ? "Tick" : "Cross"}. Arrow keys move it, Delete removes it.`);
      box.innerHTML = `<svg viewBox="0 0 1 1" aria-hidden="true">${STROKES[item.kind as "tick"].map((s) => `<polyline points="${s.map((p) => p.join(",")).join(" ")}"/>`).join("")}</svg>`;
      box.addEventListener("focus", choose);
    } else {
      const input = document.createElement("input");
      input.value = item.text;
      input.autocomplete = "off";
      input.setAttribute("aria-label", "Text on the page");
      input.addEventListener("input", () => {
        item.text = input.value;
        place();
      });
      input.addEventListener("focus", choose);
      // An empty box would be invisible in the saved file.
      input.addEventListener("blur", () => !item.text.trim() && drop());
      box.append(input, handle);
    }
    const remove = document.createElement("button");
    remove.type = "button";
    remove.textContent = "✕";
    remove.setAttribute("aria-label", "Remove");
    remove.addEventListener("click", drop);
    box.append(remove);

    const grab = marked ? box : handle;
    let drag: { x: number; y: number; from: Item } | null = null;
    grab.addEventListener("pointerdown", (e) => {
      if (e.target === remove) return;
      grab.setPointerCapture(e.pointerId);
      drag = { x: e.clientX, y: e.clientY, from: { ...item } };
      choose();
      // Keeps the words being typed in focus.
      if (!marked) e.preventDefault();
    });
    grab.addEventListener("pointermove", (e) => {
      if (!drag) return;
      item.x = drag.from.x + (e.clientX - drag.x) / sheet.clientWidth;
      item.y = drag.from.y + (e.clientY - drag.y) / sheet.clientHeight;
      place();
    });
    for (const end of ["pointerup", "pointercancel"] as const) grab.addEventListener(end, () => (drag = null));
    box.addEventListener("keydown", (e) => {
      if (e.target !== box) return;
      const step = { ArrowLeft: [-0.004, 0], ArrowRight: [0.004, 0], ArrowUp: [0, -0.004], ArrowDown: [0, 0.004] }[e.key];
      if (step) [item.x, item.y] = [item.x + step[0], item.y + step[1]];
      else if (e.key === "Delete" || e.key === "Backspace") return drop();
      else return;
      e.preventDefault();
      place();
    });
    place();
    sheet.append(box);
    return box;
  }
  let resize: (() => void) | null = null;

  // A tap that only leaves the box being typed in doesn't start another.
  let leaving = false;
  page.addEventListener("pointerdown", () => {
    const at = document.activeElement;
    leaving = Boolean(at?.matches("input, textarea, select") && sheet.contains(at));
  });
  page.addEventListener("click", (e) => {
    if (leaving || !viewer.pdf) return;
    const box = page.getBoundingClientRect();
    const letters = Number(sizes.value);
    const what = kind();
    const { width: w, height: h } = viewer.view;
    const item: Item = {
      page: viewer.current,
      kind: what,
      text: what === "date" ? today() : "",
      size: letters,
      // Marks are centred on the tap; words start there.
      x: (e.clientX - box.left) / box.width - (what === "tick" || what === "cross" ? letters / 2 / w : 0),
      y: (e.clientY - box.top) / box.height - letters / 2 / h,
    };
    items.push(item);
    const shown = show(item);
    (shown.querySelector("input") ?? shown).focus({ preventScroll: true });
  });
  sizes.addEventListener("change", () => {
    if (!active) return;
    active.size = Number(sizes.value);
    resize?.();
  });
  zoom.addEventListener("click", () => {
    const big = sheet.classList.toggle("big");
    zoom.textContent = big ? "Zoom out" : "Zoom in";
  });

  onFiles(root, ([picked]) =>
    run(root, null, async () => {
      await working(root, "Opening…");
      // Check first that the file can be saved again, so nobody fills in a PDF we can't write.
      const { openPdf } = await import("./pdf");
      await openPdf(picked);
      const opened = await openForView(picked);
      [file, items, active] = [picked, [], null];
      answers.clear();
      el(root, "[data-work]").hidden = false;
      await viewer.open(opened);
      const found = await opened.getFieldObjects();
      const boxes = found instanceof Map ? found.size : Object.keys(found ?? {}).length;
      el(root, "[data-lock]").closest("label")!.hidden = !boxes;
      say(root, boxes ? "This PDF has boxes to fill in. Type in them, or tap anywhere else to add words or a tick." : "Tap the page where you want to write.");
    }),
  );

  go.addEventListener("click", () =>
    run(root, go, async () => {
      const written = items.filter((i) => i.kind === "tick" || i.kind === "cross" || i.text.trim());
      if (!written.length && !answers.size) throw new UserError("Nothing has been filled in yet. Tap the page where you want to write.");
      await working(root, "Saving your PDF…");
      const marks: Mark[] = [];
      for (const i of written) {
        const view = (await viewer.pdf!.getPage(i.page)).getViewport({ scale: 1 });
        const at = (x: number, y: number) => view.convertToPdfPoint(i.x * view.width + x * i.size, i.y * view.height + y * i.size) as [number, number];
        if (i.kind === "tick" || i.kind === "cross") marks.push({ page: i.page - 1, kind: "lines", width: i.size * 0.13, lines: STROKES[i.kind].map((s) => s.map(([x, y]) => at(x, y))) });
        else marks.push({ page: i.page - 1, kind: "text", text: i.text, size: i.size, from: at(0, 0), to: at(1, 0), down: at(0, 1) });
      }
      const { savePdf } = await import("./fill-save");
      const blob = await savePdf(file, marks, [...answers.values()], el<HTMLInputElement>(root, "[data-lock]").checked);
      download(blob, `${baseName(file.name)}-filled.pdf`);
      say(root, `Filled PDF saved: ${size(blob.size)}.`);
    }),
  );
}
