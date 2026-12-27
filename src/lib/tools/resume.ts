import { strFromU8, unzipSync } from "fflate";
import { readPdf, wordsOf } from "./reader";
import { compare, inspect, type Resume } from "./resume-check";
import { countTool } from "@/lib/usage/client";
import { el, onFiles, run, say, UserError, working } from "./ui";
import { linesOf, textOf } from "./words";

async function fromPdf(file: File): Promise<Resume> {
  const pdf = await readPdf(file);
  const lines: string[] = [];
  for (let n = 1; n <= pdf.numPages; n++) lines.push(...linesOf(await wordsOf(await pdf.getPage(n))).map(textOf));
  const pages = pdf.numPages;
  void pdf.loadingTask.destroy();
  return { text: lines.join("\n"), pages, outside: "" };
}

function paragraphOf(node: Element) {
  let at = node.parentElement;
  while (at && at.tagName !== "w:p") at = at.parentElement;
  return at;
}

async function fromDocx(file: File): Promise<Resume> {
  let parts: Record<string, Uint8Array>;
  try {
    parts = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /^word\/(document|header\d*|footer\d*)\.xml$/.test(f.name) });
  } catch {
    parts = {};
  }
  if (!parts["word/document.xml"]) throw new UserError(`${file.name} could not be opened. Save it as PDF or DOCX and try again.`);
  const read = (bytes: Uint8Array) =>
    [...new DOMParser().parseFromString(strFromU8(bytes), "application/xml").getElementsByTagName("w:p")]
      .map((p) =>
        [...p.getElementsByTagName("*")]
          // A text box holds paragraphs of its own, which come round by themselves.
          .filter((node) => paragraphOf(node) === p)
          .map((node) => (node.tagName === "w:t" ? node.textContent : /^w:(tab|br)$/.test(node.tagName) ? " " : ""))
          .join(""),
      )
      .join("\n");
  const outside = Object.keys(parts).filter((name) => name !== "word/document.xml");
  return { text: read(parts["word/document.xml"]), pages: null, outside: outside.map((name) => read(parts[name])).join("\n") };
}

export function mountResume(root: HTMLElement) {
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const advert = el<HTMLTextAreaElement>(root, "[data-advert]");
  let resume: Resume | null = null;

  onFiles(root, ([file]) =>
    run(root, go, async () => {
      await working(root, "Reading your resume…");
      el(root, "[data-result]").hidden = true;
      resume = null;
      if (!/\.(pdf|docx|txt)$/i.test(file.name) && file.type !== "application/pdf") throw new UserError(`${file.name} isn’t a PDF, DOCX or text file. Save your resume as PDF or DOCX and try again.`);
      const next = /\.docx$/i.test(file.name) ? await fromDocx(file) : /\.txt$/i.test(file.name) ? { text: await file.text(), pages: null, outside: "" } : await fromPdf(file);
      if (next.text.replace(/\s/g, "").length < 60)
        throw new UserError("Almost no text was found, so this file is probably a picture or a scan. Software that sorts applications can’t read it either. Save your resume from the program you wrote it in.");
      resume = next;
      el(root, "[data-loaded]").textContent = file.name;
      el(root, "[data-work]").hidden = false;
      say(root, "");
      if (advert.value.trim()) check(resume);
    }),
  );

  const list = (hook: string, items: HTMLElement[]) => el(root, hook).replaceChildren(...items);
  const item = (text: string, state?: string) => {
    const li = document.createElement("li");
    li.textContent = text;
    if (state) li.dataset.state = state;
    return li;
  };

  function check(own: Resume) {
    const terms = compare(own.text, advert.value);
    const found = terms.filter((t) => t.found);
    const missing = terms.filter((t) => !t.found);
    el(root, "[data-score]").textContent = terms.length
      ? `${found.length} of the ${terms.length} words this job asks for are in your resume`
      : "No skills could be picked out of this advert. Paste the part that lists what they want.";
    list("[data-missing]", missing.map((t) => item(t.text)));
    list("[data-found]", found.map((t) => item(t.text)));
    el(root, "[data-missing-box]").hidden = !missing.length;
    el(root, "[data-found-box]").hidden = !found.length;
    list("[data-facts]", inspect(own).map((f) => item(f.text, f.ok ? "ok" : "fix")));
    el(root, "[data-result]").hidden = false;
    countTool("done");
    say(root, "");
  }

  go.addEventListener("click", () =>
    run(root, go, async () => {
      if (!resume) throw new UserError("Choose your resume first.");
      if (advert.value.trim().length < 40) throw new UserError("Paste the job advert, or the part that lists what they want.");
      check(resume);
      el(root, "[data-result]").scrollIntoView({ block: "nearest" });
    }),
  );
}
