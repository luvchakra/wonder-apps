import { decode, flat, toBlob } from "./image";
import { baseName, download, downloadZip, el, fileList, onFiles, run, say, size, working } from "./ui";
import type { Email } from "./email-read";
import type { Color, Writer } from "./writer";

const GREY: Color = [105, 107, 115];
const PICTURE = /\.(jpe?g|png|webp|gif|bmp)$/i;

export function mountEmail(root: HTMLElement) {
  const items: { file: File }[] = [];
  const go = el<HTMLButtonElement>(root, "[data-go]");
  const draw = () => {
    fileList(el(root, "[data-list]"), items, draw);
    el(root, "[data-work]").hidden = !items.length;
    say(root, "");
  };
  onFiles(root, (files) => {
    items.push(...files.map((file) => ({ file })));
    draw();
  });

  go.addEventListener("click", () =>
    run(root, go, async () => {
      // Each email is a step to read and a step to write.
      const steps = items.length * 2;
      await working(root, "Reading your emails…", 0);
      const { readEmail } = await import("./email-read");
      const { Writer } = await import("./writer");
      const { pdfBlob } = await import("./pdf");
      const order = el<HTMLSelectElement>(root, "[data-order]").value;
      const together = el<HTMLSelectElement>(root, "[data-mode]").value === "one";
      const attach = el<HTMLInputElement>(root, "[data-attach]").checked;

      const mails: { name: string; mail: Email }[] = [];
      for (const { file } of items) {
        await working(root, `Reading ${mails.length + 1} of ${items.length}…`, mails.length / steps);
        mails.push({ name: baseName(file.name), mail: await readEmail(file) });
      }
      // An email with no date keeps to the end, whichever way the rest are sorted.
      if (order !== "list")
        mails.sort((a, b) => {
          const [x, y] = [a.mail.sent?.getTime(), b.mail.sent?.getTime()];
          if (x === undefined || y === undefined) return Number(x === undefined) - Number(y === undefined);
          return order === "old" ? x - y : y - x;
        });

      const missed: string[] = [];
      const done: { name: string; blob: Blob }[] = [];
      let out: Writer | null = null;
      for (const [i, { name, mail }] of mails.entries()) {
        await working(root, `Creating your PDF, email ${i + 1} of ${mails.length}…`, (mails.length + i) / steps);
        if (!out || !together) out = await Writer.create();
        missed.push(...(await write(out, mail, attach)));
        if (!together) done.push({ name: `${name}.pdf`, blob: await pdfBlob(out.doc) });
      }
      const pages = out!.doc.getPageCount();
      let result = "";
      if (done.length > 1) {
        await downloadZip(done, "emails.zip");
        result = `ZIP saved with ${done.length} PDFs.`;
      } else {
        const blob = done[0]?.blob ?? (await pdfBlob(out!.doc));
        download(blob, mails.length === 1 ? `${mails[0].name}.pdf` : "emails.pdf");
        result = `PDF saved: ${pages} ${pages === 1 ? "page" : "pages"}, ${size(blob.size)}.`;
      }
      say(root, missed.length ? `${result} Named in the PDF but not added as pages: ${missed.slice(0, 5).join(", ")}${missed.length > 5 ? ` and ${missed.length - 5} more` : ""}.` : result);
    }),
  );
}

/** Adds one email, starting on a new page. Returns the attachments that could not become pages. */
async function write(out: Writer, mail: Email, attach: boolean) {
  const { MARGIN } = await import("./writer");
  const { openPdf } = await import("./pdf");
  out.newPage();
  await out.paragraph(mail.subject || "(No subject)", { size: 15, bold: true });
  out.y += 6;
  const real = mail.files.filter((f) => !f.inline || !PICTURE.test(f.name) || f.bytes.length > 20_000);
  const facts: [string, string][] = [
    ["From", mail.from],
    ["To", mail.to],
    ["Cc", mail.cc],
    ["Date", mail.sent ? mail.sent.toLocaleString("en-GB", { weekday: "short", day: "numeric", month: "long", year: "numeric", hour: "2-digit", minute: "2-digit", timeZoneName: "short" }) : ""],
    ["Files", real.map((f) => `${f.name} (${size(f.bytes.length)})`).join(", ")],
  ];
  for (const [label, value] of facts) {
    if (!value) continue;
    for (const [i, line] of out.wrap(value, out.inner - 46, { size: 9.5 }).entries()) {
      if (out.room < 14) out.newPage();
      if (!i) await out.line(label, MARGIN, out.y, { size: 9.5, bold: true, color: GREY });
      await out.line(line, MARGIN + 46, out.y, { size: 9.5 });
      out.y += 13.5;
    }
  }
  out.y += 6;
  out.box(MARGIN, out.y, out.inner, 0.8, [200, 200, 206]);
  out.y += 14;
  await out.paragraph(mail.text || "(This email has no text.)", { size: 10.5 });

  if (!attach) return [];
  const missed: string[] = [];
  const pdfs = [];
  for (const file of real) {
    try {
      if (/\.pdf$/i.test(file.name)) pdfs.push(await openPdf(new File([file.bytes], file.name)));
      else if (PICTURE.test(file.name)) {
        const picture = await decode(new File([file.bytes], file.name));
        const canvas = flat(picture, Math.min(1, 1800 / Math.max(picture.width, picture.height)));
        picture.close();
        const image = await out.doc.embedJpg(await (await toBlob(canvas, "image/jpeg", 0.88)).arrayBuffer());
        const fit = image.scaleToFit(Math.min(out.inner, image.width * 0.75), Math.min(690, image.height * 0.75));
        if (out.room < fit.height + 40) out.newPage();
        out.y += 14;
        await out.line(out.wrap(file.name, out.inner, { size: 9, bold: true })[0], MARGIN, out.y, { size: 9, bold: true, color: GREY });
        out.y += 15;
        out.image(image, MARGIN, out.y, fit.width, fit.height);
        out.y += fit.height;
      } else missed.push(file.name);
    } catch {
      missed.push(file.name);
    }
  }
  for (const doc of pdfs) for (const page of await out.doc.copyPages(doc, doc.getPageIndices())) out.doc.addPage(page);
  return missed;
}
