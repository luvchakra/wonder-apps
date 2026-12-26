import { UserError } from "./ui";

export type Email = {
  subject: string;
  from: string;
  to: string;
  cc: string;
  /** Null when the file doesn't say. */
  sent: Date | null;
  text: string;
  files: { name: string; bytes: Uint8Array<ArrayBuffer>; inline: boolean }[];
};
type Person = { name?: string; address?: string };

const person = ({ name, address }: Person) => (name && address && name !== address ? `${name} <${address}>` : address || name || "");
const list = (all: Person[]) => all.map(person).filter(Boolean).join(", ");
const when = (value?: string) => {
  const date = value ? new Date(value) : null;
  return date && !Number.isNaN(date.getTime()) ? date : null;
};

export async function readEmail(file: File): Promise<Email> {
  const bytes = await file.arrayBuffer();
  const head = new Uint8Array(bytes.slice(0, 4));
  try {
    return head[0] === 0xd0 && head[1] === 0xcf ? await readMsg(bytes) : await readEml(bytes);
  } catch (error) {
    if (!(error instanceof UserError)) console.warn(error);
    throw new UserError(`${file.name} could not be read as an email. Add files ending in .eml or .msg.`);
  }
}

async function readEml(bytes: ArrayBuffer): Promise<Email> {
  const { default: PostalMime } = await import("postal-mime");
  const mail = await PostalMime.parse(bytes, { attachmentEncoding: "arraybuffer" });
  if (!mail.from && !mail.subject && !mail.date) throw new UserError("Not an email");
  const everyone = (all: typeof mail.to) => list((all ?? []).flatMap((a): Person[] => a.group ?? [a]));
  return {
    subject: mail.subject ?? "",
    from: everyone(mail.from ? [mail.from] : []),
    to: everyone(mail.to),
    cc: everyone(mail.cc),
    sent: when(mail.date),
    text: bestText(mail.text, mail.html),
    files: mail.attachments.map((a) => ({
      name: a.filename || "Unnamed file",
      bytes: new Uint8Array(a.content as ArrayBuffer),
      inline: a.disposition === "inline" || Boolean(a.related),
    })),
  };
}

async function readMsg(bytes: ArrayBuffer): Promise<Email> {
  const { default: MsgReader } = await import("@kenjiuno/msgreader");
  const reader = new MsgReader(bytes);
  const mail = reader.getFileData();
  if (mail.dataType !== "msg") throw new UserError("Not an email");
  const who = (kind: string) => list((mail.recipients ?? []).filter((r) => (r.recipType ?? "to") === kind).map((r) => ({ name: r.name, address: r.smtpAddress ?? (r.email?.includes("@") ? r.email : undefined) })));
  return {
    subject: mail.subject ?? "",
    from: person({ name: mail.senderName, address: mail.senderSmtpAddress ?? (mail.senderEmail?.includes("@") ? mail.senderEmail : undefined) }),
    to: who("to"),
    cc: who("cc"),
    sent: when(mail.clientSubmitTime ?? mail.messageDeliveryTime ?? mail.creationTime),
    text: bestText(mail.body, mail.bodyHtml ?? (mail.html ? new TextDecoder().decode(mail.html) : undefined)),
    files: (mail.attachments ?? [])
      .filter((a) => !a.innerMsgContent)
      .map((a) => {
        const { fileName, content } = reader.getAttachment(a);
        return { name: fileName || a.fileName || "Unnamed file", bytes: new Uint8Array(content), inline: Boolean(a.attachmentHidden || a.pidContentId) };
      }),
  };
}

/** The plain version of an email, unless it is empty or only says “open this in a browser”. */
function bestText(plain?: string, html?: string) {
  const text = plain?.trim() ?? "";
  if (!html) return text;
  const fromHtml = htmlToText(html);
  return !text || fromHtml.length > text.length * 3 ? fromHtml : text;
}

const BLOCK = /^(address|article|blockquote|center|div|dl|dt|dd|fieldset|footer|form|h[1-6]|header|hr|li|main|ol|p|pre|section|table|tr|ul)$/;

/** The words of an email's HTML. Nothing in it is run or fetched, so tracking pictures stay unopened. */
export function htmlToText(html: string) {
  let out = "";
  const walk = (node: Node) => {
    if (node.nodeType === Node.TEXT_NODE) {
      out += (node.textContent ?? "").replace(/[ \t\r\n]+/g, " ");
      return;
    }
    if (!(node instanceof Element)) return;
    const tag = node.localName;
    if (/^(head|style|script|title|template|noscript)$/.test(tag) || /display\s*:\s*none/i.test(node.getAttribute("style") ?? "")) return;
    if (tag === "br") return void (out += "\n");
    if (BLOCK.test(tag)) out += "\n";
    if (tag === "li") out += "• ";
    node.childNodes.forEach(walk);
    if (tag === "a") {
      const href = node.getAttribute("href") ?? "";
      const words = node.textContent?.trim() ?? "";
      if (/^https?:/i.test(href) && words && href.length < 120 && !href.includes(words)) out += ` (${href})`;
    }
    if (tag === "td" || tag === "th") out += "   ";
    if (BLOCK.test(tag)) out += tag === "p" ? "\n\n" : "\n";
  };
  walk(new DOMParser().parseFromString(html, "text/html").body);
  return out
    .replace(/[ \u00a0]+\n/g, "\n")
    .replace(/\n[ \u00a0]+/g, "\n")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}
