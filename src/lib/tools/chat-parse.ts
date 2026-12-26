/** Reads the text file WhatsApp makes with “Export chat”, from an iPhone or an Android phone. */
export type Message = {
  /** Date and time exactly as the phone wrote them: 5/6 can be June or May, and only the phone knew. */
  date: string;
  time: string;
  /** Null for notices such as “Asha joined”. */
  sender: string | null;
  text: string;
  /** The file sent with it, when it was a photo, video or document. */
  file?: string;
};

const MARKS = /[\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/g;
const DATE = String.raw`(\d{1,4}[./-]\d{1,2}[./-]\d{1,4}),?\s+`;
const TIME = String.raw`(\d{1,2}[:.]\d{2}(?:[:.]\d{2})?(?:\s?[\p{L}.]{1,8}(?:\s[\p{L}.]{1,3})?)?)`;
const STARTS = [new RegExp(String.raw`^\[${DATE}${TIME}\]\s?(.*)$`, "u"), new RegExp(String.raw`^${DATE}${TIME}\s[-–]\s(.*)$`, "u")];
// iPhone: <attached: 0001-PHOTO.jpg>. Android: IMG-0001.jpg (file attached). The words change with the phone's language.
const ATTACHED = [/<[^<>:]+:\s*([^<>\n]+\.\w{2,5})>/, /^([^\n]+?\.\w{2,5}) \([^()\n]+\)(?=\n|$)/];

export function parseChat(raw: string): Message[] {
  const messages: Message[] = [];
  for (const line of raw.replace(/\r\n?/g, "\n").split("\n")) {
    const clean = line.replace(MARKS, "").replace(/[\u00a0\u202f]/g, " ");
    const start = STARTS.map((s) => s.exec(clean)).find(Boolean);
    if (!start) {
      const last = messages.at(-1);
      if (last) last.text += `\n${clean}`;
      continue;
    }
    const [, date, time, rest] = start;
    // A notice can hold a colon too, but then its words before it are quoted or run long.
    const said = /^([^:“”"]{1,60}):(?:\s([\s\S]*))?$/.exec(rest);
    messages.push({ date, time, sender: said ? said[1] : null, text: said ? (said[2] ?? "") : rest });
  }
  for (const m of messages) {
    const found = ATTACHED.map((a) => a.exec(m.text)).find(Boolean);
    if (found) {
      m.file = found[1].trim();
      m.text = m.text.replace(found[0], "");
    }
    m.text = m.text.trim();
  }
  return messages;
}

/** Everyone who wrote, busiest first. */
export function people(messages: Message[]) {
  const counts = new Map<string, number>();
  for (const m of messages) if (m.sender) counts.set(m.sender, (counts.get(m.sender) ?? 0) + 1);
  return [...counts].sort((a, b) => b[1] - a[1]).map(([name]) => name);
}

/** “WhatsApp Chat with Asha.txt” and “WhatsApp Chat - Asha.zip” both give “Asha”. */
export const chatName = (fileName: string) => /^WhatsApp Chat (?:with|-) (.+?)(?: ?\(\d+\))?\.(?:txt|zip)$/i.exec(fileName)?.[1] ?? null;
