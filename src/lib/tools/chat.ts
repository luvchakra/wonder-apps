import type { PDFImage } from "@cantoo/pdf-lib";
import { unzipSync } from "fflate";
import { chatName, parseChat, people, type Message } from "./chat-parse";
import { decode, flat, toBlob } from "./image";
import { el, onFiles, download, run, say, size, UserError, working } from "./ui";
import type { Color } from "./writer";

const PICTURE = /\.(jpe?g|png|webp|gif|heic)$/i;
const KINDS: [RegExp, string][] = [
  [PICTURE, "Photo"],
  [/\.(mp4|mov|3gp|avi|mkv)$/i, "Video"],
  [/\.(opus|m4a|mp3|ogg|aac|amr|wav)$/i, "Voice or audio"],
  [/\.vcf$/i, "Contact card"],
];
const kindOf = (name: string) => KINDS.find(([test]) => test.test(name))?.[1] ?? "Document";

const MINE: Color = [221, 240, 222];
const THEIRS: Color = [240, 240, 243];
const GREY: Color = [105, 107, 115];

export function mountChat(root: HTMLElement) {
  const work = el(root, "[data-work]");
  const me = el<HTMLSelectElement>(root, "[data-me]");
  const photos = el<HTMLInputElement>(root, "[data-photos]");
  const go = el<HTMLButtonElement>(root, "[data-go]");
  let messages: Message[] = [];
  let title = "";
  let zip: Uint8Array | null = null;
  let inside = new Map<string, string>();

  onFiles(root, ([file]) =>
    run(root, go, async () => {
      work.hidden = true;
      await working(root, "Reading the chat…");
      let bytes: Uint8Array | null = new Uint8Array(await file.arrayBuffer());
      const entries = new Map<string, string>();
      let chatFile = file.name;
      let text = "";
      if (bytes[0] === 0x50 && bytes[1] === 0x4b) {
        let found: Record<string, Uint8Array>;
        try {
          found = unzipSync(bytes, {
            filter: (f) => {
              entries.set(f.name.split("/").pop()!, f.name);
              return /\.txt$/i.test(f.name);
            },
          });
        } catch {
          throw new UserError(`${file.name} is damaged or was not fully downloaded. Export the chat again and add the new file.`);
        }
        // A shared text document can sit beside the chat itself, so take the file that reads as a chat.
        const best = Object.entries(found)
          .map(([name, data]) => ({ name: name.split("/").pop()!, text: new TextDecoder().decode(data) }))
          .map((t) => ({ ...t, count: parseChat(t.text).length }))
          .sort((a, b) => Number(isChatFile(b.name)) - Number(isChatFile(a.name)) || b.count - a.count)[0];
        if (!best) throw new UserError("There is no chat in this ZIP file. In WhatsApp, open the chat and choose Export chat.");
        text = best.text;
        if (chatName(best.name)) chatFile = best.name;
      } else {
        text = new TextDecoder().decode(bytes);
        bytes = null;
      }
      const read = parseChat(text);
      if (!read.length) throw new UserError("This doesn’t look like a chat exported from WhatsApp. Open the chat, choose Export chat, and add the file it makes.");
      [messages, zip, inside] = [read, bytes, entries];
      const names = people(messages);
      title = chatName(chatFile) ?? names.slice(0, 3).join(", ");
      me.replaceChildren(new Option("Nobody", ""), ...names.map((n) => new Option(n)));
      // In a chat between two people, the one it isn't named after is probably the visitor.
      me.value = names.length === 2 && names.includes(title) ? names.find((n) => n !== title)! : "";
      const pictures = messages.filter((m) => m.file && PICTURE.test(m.file) && inside.has(m.file)).length;
      photos.disabled = !pictures;
      photos.checked = pictures > 0;
      const count = (n: number, one: string) => `${n.toLocaleString("en")} ${one}${n === 1 ? "" : "s"}`;
      el(root, "[data-loaded]").textContent = `${title}: ${count(messages.length, "message")}, ${pictures ? count(pictures, "photo") : "no photos in this file"}`;
      work.hidden = false;
      say(root, "");
    }),
  );

  go.addEventListener("click", () =>
    run(root, go, async () => {
      await working(root, "Creating your PDF…", 0);
      const { breathe, MARGIN, Writer } = await import("./writer");
      const { pdfBlob } = await import("./pdf");
      const out = await Writer.create();
      const most = out.inner * 0.72;
      const PAD = 8;
      const STEP = 13.5;
      out.newPage();
      await out.paragraph(title, { size: 17, bold: true });
      await out.paragraph(`${messages.length.toLocaleString("en")} messages, ${messages[0].date} to ${messages.at(-1)!.date}`, { color: GREY });
      out.y += 8;

      let [day, speaker, unread]: [string, string | null, number] = ["", null, 0];
      for (const [i, m] of messages.entries()) {
        if (i % 40 === 39) {
          void working(root, "Creating your PDF…", i / messages.length);
          await breathe();
        }
        const centre = async (text: string) => {
          for (const line of out.wrap(text, out.inner * 0.8, { size: 8.5 })) {
            if (out.room < 16) out.newPage();
            await out.line(line, MARGIN + (out.inner - out.width(line, { size: 8.5 })) / 2, out.y, { size: 8.5, color: GREY });
            out.y += 12;
          }
          out.y += 5;
        };
        if (m.date !== day) {
          out.y += 5;
          if (out.room < 60) out.newPage();
          await centre(m.date);
          [day, speaker] = [m.date, null];
        }
        if (!m.sender) {
          await centre(m.text);
          speaker = null;
          continue;
        }

        const mine = m.sender === me.value;
        let picture: { image: PDFImage; width: number; height: number } | null = null;
        let text = m.text;
        if (m.file) {
          const path = inside.get(m.file);
          if (path && photos.checked && PICTURE.test(m.file)) {
            try {
              picture = await photo(out.doc, zip!, path, m.file, most - PAD * 2);
            } catch {
              unread++;
            }
          }
          if (!picture) text = `[${kindOf(m.file)}: ${m.file}]${text ? `\n${text}` : ""}`;
        }
        const lines = text ? out.wrap(text, most - PAD * 2) : [];
        const name = m.sender !== speaker && !mine ? out.wrap(m.sender, most - PAD * 2, { size: 9, bold: true })[0] : "";
        const stamp = { size: 7.5, color: GREY };
        const wide = Math.max(picture?.width ?? 0, name ? out.width(name, { size: 9, bold: true }) : 0, out.width(m.time, stamp), ...lines.map((l) => out.width(l))) + PAD * 2;
        const x = mine ? MARGIN + out.inner - wide : MARGIN;
        if (m.sender !== speaker) out.y += 4;
        speaker = m.sender;

        // A long message runs over several pages, one bubble on each.
        let first = true;
        do {
          const head = first ? (name ? 13 : 0) + (picture ? picture.height + 6 : 0) : 0;
          if (out.room < head + PAD * 2 + 10 + (lines.length ? STEP : 0)) out.newPage();
          const now = lines.splice(0, Math.max(1, Math.floor((out.room - head - PAD * 2 - 10) / STEP)));
          const end = !lines.length;
          const tall = head + now.length * STEP + PAD * 2 + (end ? 6 : 0);
          out.box(x, out.y, wide, tall, mine ? MINE : THEIRS);
          let y = out.y + PAD;
          if (first && name) {
            await out.line(name, x + PAD, y, { size: 9, bold: true, color: [47, 91, 255] });
            y += 13;
          }
          if (first && picture) {
            out.image(picture.image, x + PAD, y, picture.width, picture.height);
            y += picture.height + 6;
          }
          for (const line of now) {
            if (line) await out.line(line, x + PAD, y);
            y += STEP;
          }
          if (end) await out.line(m.time, x + wide - PAD - out.width(m.time, stamp), out.y + tall - 12, stamp);
          out.y += tall + 3;
          first = false;
        } while (lines.length);
      }

      const pages = out.doc.getPages();
      for (const [i, page] of pages.entries()) {
        out.page = page;
        const label = `${i + 1} / ${pages.length}`;
        await out.line(label, MARGIN + (out.inner - out.width(label, { size: 8 })) / 2, 812, { size: 8, color: GREY });
      }
      const blob = await pdfBlob(out.doc);
      download(blob, `Chat ${title.replace(/[\\/:*?"<>|]+/g, " ").slice(0, 80)}.pdf`);
      say(root, `PDF saved: ${pages.length} ${pages.length === 1 ? "page" : "pages"}, ${size(blob.size)}.${unread ? ` ${unread} ${unread === 1 ? "picture" : "pictures"} could not be opened, so only the file name is shown.` : ""}`);
    }),
  );
}

const isChatFile = (name: string) => name === "_chat.txt" || Boolean(chatName(name));

/** One photo from the ZIP, made small enough that a long chat still gives a PDF people can send. */
async function photo(doc: import("@cantoo/pdf-lib").PDFDocument, zip: Uint8Array, path: string, name: string, most: number) {
  const bytes = unzipSync(zip, { filter: (f) => f.name === path })[path];
  const picture = await decode(new File([bytes as BlobPart], name));
  const canvas = flat(picture, Math.min(1, 1100 / Math.max(picture.width, picture.height)));
  picture.close();
  const image = await doc.embedJpg(await (await toBlob(canvas, "image/jpeg", 0.8)).arrayBuffer());
  const scale = Math.min(0.75, Math.min(most, 260) / image.width, 300 / image.height);
  return { image, width: image.width * scale, height: image.height * scale };
}
