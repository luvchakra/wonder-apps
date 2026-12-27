import { countTool } from "@/lib/usage/client";
import { baseName, download, el, run, say, size, UserError, working } from "./ui";

/** Copy and save buttons (data-copy, data-<hook>) under a text box the visitor may have corrected. */
export function textButtons(root: HTMLElement, box: HTMLTextAreaElement, source: () => string, files: Record<string, [ending: string, make: (text: string) => Promise<Blob>]>) {
  const text = () => {
    if (!box.value.trim()) throw new UserError("There is no text to save yet.");
    return box.value;
  };
  for (const [hook, [ending, make]] of Object.entries(files)) {
    const button = el<HTMLButtonElement>(root, `[data-${hook}]`);
    button.addEventListener("click", () =>
      run(root, button, async () => {
        const value = text();
        await working(root, "Making your file…");
        const blob = await make(value);
        download(blob, `${baseName(source())}-text.${ending}`);
        say(root, `Saved, ${size(blob.size)}.`);
      }),
    );
  }
  const copy = el<HTMLButtonElement>(root, "[data-copy]");
  copy.addEventListener("click", () =>
    run(root, copy, async () => {
      const value = text();
      try {
        await navigator.clipboard.writeText(value);
      } catch {
        box.select();
        throw new UserError("Your browser didn’t allow copying. The text is selected, so copy it yourself.");
      }
      countTool("done");
      say(root, "Copied.");
    }),
  );
}
