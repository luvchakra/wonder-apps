import { baseName, download, el, onFiles, run, say, size, UserError, working } from "./ui";

export function mountUnlock(root: HTMLElement) {
  const form = el<HTMLFormElement>(root, "[data-work]");
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const password = el<HTMLInputElement>(root, "[data-password]");
  let file: File;

  onFiles(root, ([picked]) => {
    file = picked;
    el(root, "[data-loaded]").textContent = `${file.name}, ${size(file.size)}`;
    form.hidden = false;
    password.value = "";
    password.focus();
    say(root, "");
  });
  el<HTMLInputElement>(root, "[data-show]").addEventListener("change", (e) => (password.type = (e.target as HTMLInputElement).checked ? "text" : "password"));
  form.addEventListener("submit", (e) => {
    e.preventDefault();
    run(root, go, async () => {
      if (!password.value) throw new UserError("Type the password you use to open this PDF.");
      await working(root, "Removing the password…");
      const { pdfBlob, unlock } = await import("./pdf");
      const doc = await unlock(file, password.value);
      if (!doc) return say(root, "This PDF already opens without a password, so there is nothing to remove.");
      const blob = await pdfBlob(doc);
      download(blob, `${baseName(file.name)}-unlocked.pdf`);
      password.value = "";
      say(root, `PDF saved without a password: ${size(blob.size)}. Your original file still has its password.`);
    });
  });
}
