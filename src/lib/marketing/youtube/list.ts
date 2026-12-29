/**
 * The list behind /dashboard/marketing/upload: one row per video file, with everything YouTube is told
 * about it. Pure, and shared by the page and its tests. Times are India time everywhere, whatever
 * clock the computer is set to.
 */
export type Answer = "" | "yes" | "no";
/** A picture or subtitles: the file itself in this browser's list, its place in Google Drive in the server's, or subtitles typed on the page. */
export type Extra = { name: string; blob?: Blob; drive?: string; text?: string };
/** What a video is, as Google Drive read it from the file itself. A value it hasn't worked out yet is left out. */
export type Shape = { width?: number; height?: number; ms?: number };
export type Row = {
  /** The channel and the file's fingerprint: the same file can't be on a channel's list twice. */
  key: string;
  channel: string;
  print: string;
  file: { name: string; size: number };
  /** Set on a video that the server takes from Google Drive. `check` is Drive's checksum of the content. */
  drive?: { id: string; type: string; check: string };
  title: string;
  description: string;
  /** Separated by commas, as in YouTube Studio. */
  tags: string;
  category: string;
  /** A playlist's name, or "". */
  playlist: string;
  /** India time. Both are ignored when `hold` is on: the video is uploaded and stays private. */
  day: string;
  time: string;
  hold: boolean;
  /** What the channel's owner states to YouTube. Never filled in without them. */
  kids: Answer;
  ai: Answer;
  picture?: Extra;
  subtitles?: Extra & { lang: string };
  /** Upload although a video with this title is already on the channel. */
  again: boolean;
  /** An upload that was begun. YouTube keeps what it received for a while under this address. */
  upload?: { url: string; at: number };
  videoId?: string;
  /** What was sent after the video itself. A text is why it failed. */
  sent?: { picture?: true | string; subtitles?: true | string; playlist?: true | string };
  /** Upload at once and make it public, whatever the timetable says. */
  now?: boolean;
  /* Only on the server's list, which comes from the linked Google Drive folder: */
  /** The time is one of the folder's posting times, given by the timetable. Without it the time is the founder's or the file's. */
  slot?: boolean;
  /** The time it was planned for and couldn't keep. */
  late?: number;
  /** Not to be posted, on the founder's word or because the channel has it already. */
  skip?: boolean;
  /** In a folder named "On hold": shown, but not sent. */
  held?: boolean;
  /** Everybody can see it: YouTube said so. */
  live?: boolean;
  /** Only shown. Nothing about an upload depends on it. */
  shape?: Shape;
  /** What the founder changed on the page. The files no longer change it. */
  own?: string[];
  /** Why this one didn't go, in one line. */
  problem?: string;
  /** The same file, or the same title, found on the channel. */
  found?: { id: string; title: string; same: "file" | "title" };
};

export const CATEGORIES = { "27": "Education", "22": "People & Blogs", "24": "Entertainment", "1": "Film & Animation", "26": "Howto & Style", "28": "Science & Technology", "25": "News & Politics" } as const;
/** YouTube publishes at once when the time has passed, so a time must be at least this far ahead when an upload begins. */
export const LEAD_MS = 15 * 60_000;
/** An upload still running this close to its time is stopped, so that it can't go public by finishing late. */
export const CUTOFF_MS = 2 * 60_000;

export const newRow = (channel: string, print: string, file: { name: string; size: number }): Row => ({
  key: `${channel}:${print}`, channel, print, file, title: "", description: "", tags: "", category: "27", playlist: "", day: "", time: "", hold: false, kids: "", ai: "", again: false,
});

/* Short or long video ------------------------------------------------------------------------ */
/**
 * YouTube's rule: square or upright, and up to three minutes long, is a Short. Anything wider or longer is a long video.
 * Source: YouTube Help, "Understand three-minute YouTube Shorts" (support.google.com/youtube/answer/15424877), read on
 * 2026-12-29. YouTube decides by itself; this only says beforehand what it will do.
 */
export const SHORT_MS = 180_000;
/** Null while it can't be known. One fact is enough when it settles it alone. */
export function lengthKind(s: Shape | undefined): "short" | "long" | null {
  const wide = s?.width && s.height ? s.width > s.height : null;
  const over = s?.ms ? s.ms > SHORT_MS : null;
  return wide || over ? "long" : wide === false && over === false ? "short" : null;
}
/** The label, and with why: "Short: upright, 0:42". */
export function sayKind(s: Shape | undefined): { label: string; why: string } {
  const kind = lengthKind(s);
  const known = !!(s?.width && s.height);
  if (!kind) { const label = known ? "Length not known yet" : "Shape not known yet"; return { label, why: label }; }
  const label = kind === "short" ? "Short" : "Long video";
  const over = !!s?.ms && s.ms > SHORT_MS;
  // A moment over three minutes isn't said as 3:00, which would be a Short.
  const sec = Math.max(Math.floor((s?.ms ?? 0) / 1000), over ? SHORT_MS / 1000 + 1 : 0);
  const [h, m, two] = [Math.floor(sec / 3600), Math.floor(sec / 60) % 60, (n: number) => String(n).padStart(2, "0")];
  const form = !known ? "" : s!.width! > s!.height! ? "wide" : s!.width === s!.height ? "square" : "upright";
  const why = [form, s?.ms ? (h ? `${h}:${two(m)}` : String(m)) + `:${two(sec % 60)}` : "", over && form !== "wide" ? "over 3 minutes" : ""].filter(Boolean);
  return { label, why: `${label}: ${why.join(", ")}` };
}

/* Times ------------------------------------------------------------------------------------ */
const IST = 330 * 60_000;
/** Milliseconds for a day and time in India, or null when they aren't both real. */
export function instant(day: string, time: string): number | null {
  if (!/^\d{4}-\d\d-\d\d$/.test(day) || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time)) return null;
  const at = Date.parse(`${day}T${time}:00+05:30`);
  return Number.isNaN(at) || inIndia(at).day !== day ? null : at;
}
export function inIndia(at: number): { day: string; time: string } {
  const s = new Date(at + IST).toISOString();
  return { day: s.slice(0, 10), time: s.slice(11, 16) };
}
const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const clock12 = (time: string) => {
  const [h, m] = time.split(":").map(Number);
  return `${h % 12 || 12}:${String(m).padStart(2, "0")} ${h < 12 ? "AM" : "PM"}`;
};
/** "Wed 30 Dec, 8:15 PM", India time. */
export function sayTime(at: number): string {
  const { day, time } = inIndia(at);
  const week = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][new Date(`${day}T00:00:00Z`).getUTCDay()];
  return `${week} ${Number(day.slice(8))} ${MONTHS[Number(day.slice(5, 7)) - 1]}, ${clock12(time)}`;
}
export const rowInstant = (r: Pick<Row, "day" | "time" | "hold" | "now">) => (r.hold || r.now ? null : instant(r.day, r.time));

const dayAfter = (day: string, n: number) => new Date(Date.parse(`${day}T00:00:00Z`) + n * 86_400_000).toISOString().slice(0, 10);
/** Gives `count` times: every `every` days from `from`, at each of `times`. Times too close to now, and those already used on the channel, are left out. */
export function spread(count: number, from: string, times: string[], every: number, now: number, taken: Set<number> = new Set()): { day: string; time: string }[] {
  const clocks = [...new Set(times)].filter((t) => instant(from, t) !== null).sort();
  const out: { day: string; time: string }[] = [];
  if (!clocks.length || !Number.isInteger(every) || every < 1) return out;
  for (let day = from, n = 0; out.length < count && n < 2000; day = dayAfter(day, every), n++)
    for (const time of clocks) {
      const at = instant(day, time)!;
      if (out.length < count && at >= now + LEAD_MS && !taken.has(at)) out.push({ day, time });
    }
  return out;
}

/* What YouTube accepts ---------------------------------------------------------------------- */
export const splitTags = (tags: string) => [...new Set(tags.split(/[,\n]/).map((t) => t.trim().replace(/^#/, "")).filter(Boolean))];
/** YouTube counts the commas, and quotes around a tag with a space in it. */
const tagsLength = (tags: string[]) => tags.reduce((s, t) => s + t.length + (t.includes(" ") ? 2 : 0), Math.max(0, tags.length - 1));

/** What is wrong with everything but the time, in plain words. */
export function gaps(r: Row): string[] {
  const why: string[] = [];
  const title = r.title.trim();
  if (!title) why.push("Add a title");
  else if (title.length > 100) why.push(`The title is ${title.length - 100} characters too long`);
  if (r.description.length > 5000) why.push(`The description is ${r.description.length - 5000} characters too long`);
  if (/[<>]/.test(title + r.description)) why.push("YouTube doesn't allow < or > in the title or description");
  if (tagsLength(splitTags(r.tags)) > 500) why.push("The tags are longer than 500 characters");
  if (!r.kids) why.push("Say whether it is made for kids");
  if (!r.ai) why.push("Say whether it has realistic AI content");
  if (r.found?.same === "file") why.push("This file is already on the channel");
  if (r.found?.same === "title" && !r.again) why.push("A video with this title is already on the channel");
  return why;
}

/** What has to be put right before this video can go. Empty when it is ready. */
export function missing(r: Row, now: number): string[] {
  const why = gaps(r);
  if (r.hold || r.now) return why;
  const at = instant(r.day, r.time);
  if (at === null) why.push("Choose a date and time");
  else if (at < now + LEAD_MS) why.push(at < now ? "That time has passed" : "That time is less than 15 minutes away");
  return why;
}

/** The body of the upload. Private until its time, unless the founder pressed Upload now. */
export function metadata(r: Row) {
  const at = rowInstant(r);
  if (!r.hold && !r.now && at === null) throw new Error("A video without a time can't be scheduled.");
  const tags = splitTags(r.tags);
  return {
    snippet: { title: r.title.trim(), description: r.description.trim(), categoryId: r.category, ...(tags.length ? { tags } : {}) },
    status: {
      privacyStatus: r.now ? ("public" as const) : ("private" as const),
      ...(at === null ? {} : { publishAt: new Date(at).toISOString() }),
      selfDeclaredMadeForKids: r.kids === "yes",
      containsSyntheticMedia: r.ai === "yes",
    },
  };
}

/** On YouTube, with something still to add to it. */
export const owed = (r: Row) => !!r.videoId && ((!!r.picture && r.sent?.picture !== true) || (!!r.subtitles && r.sent?.subtitles !== true) || (!!r.playlist && r.sent?.playlist !== true));
export const failed = (r: Row) => Object.values(r.sent ?? {}).filter((x): x is string => typeof x === "string");

/** YouTube's free allowance a day, besides 100 uploads: 50 for a picture, 50 for a playlist, 400 for subtitles, a little for checks. */
export const DAY_UNITS = 10_000;
export const units = (rows: Row[]) => rows.reduce((s, r) => s + (r.picture ? 50 : 0) + (r.playlist ? 50 : 0) + (r.subtitles ? 400 : 0) + 2, 10);

/** When the free allowance starts again: midnight in California, in India time. */
export function allowanceBack(now: number): number {
  const hour = Number(new Intl.DateTimeFormat("en-US", { timeZone: "America/Los_Angeles", hour: "numeric", hourCycle: "h23" }).format(now));
  const next = new Date(now);
  next.setUTCMinutes(0, 0, 0);
  return next.getTime() + (24 - hour) * 3_600_000;
}

/* Files that belong to a video, and lists that are pasted ------------------------------------ */
const base = (name: string) => name.replace(/\.[^.]+$/, "").toLowerCase();
export const kindOf = (name: string): "video" | "picture" | "subtitles" | "text" | null =>
  /\.(mp4|mov|m4v|webm|mkv|avi|mpe?g|wmv|flv|3gp)$/i.test(name) ? "video"
  : /\.(jpe?g|png)$/i.test(name) ? "picture"
  : /\.(srt|vtt|sbv)$/i.test(name) ? "subtitles"
  : /\.txt$/i.test(name) ? "text" : null;

/** A name without its ending, brackets, commas and the word YouTube: "Park, English (YouTube wide).mp4" is "park-english-wide". */
const stem = (name: string) => base(name).split(/[\s()[\],_.-]+/).filter((w) => w && w !== "youtube").join("-");
const ROLE = /-(description|desc|details|info|title|text|cover|thumbnail|thumb|picture|captions?|subtitles?|subs?)$/;
const LANG = /-(en|hi|english|hindi)$/;
/**
 * Which videos a picture, subtitles or text file belongs to: those with the same name, or whose name goes on
 * after it. "01-park-description.txt" is for "01-park-short.mp4" and "01-park-wide.mp4"; "01-park-wide-cover.jpg" only for the second.
 */
export function belongsTo(name: string, videos: string[]): string[] {
  let s = stem(name);
  const fits = () => (s ? videos.filter((v) => { const b = stem(v); return b === s || b.startsWith(`${s}-`); }) : []);
  if (fits().length) return fits();
  for (let cut = s.replace(ROLE, ""); cut !== s; cut = s.replace(ROLE, "")) s = cut;
  return fits().length || !LANG.test(s) ? fits() : ((s = s.replace(LANG, "").replace(ROLE, "")), fits());
}
export const subtitleLanguage = (name: string) => (LANG.exec(stem(name).replace(ROLE, ""))?.[1] ?? LANG.exec(stem(name))?.[1] ?? "en").slice(0, 2);

export type Details = Partial<Pick<Row, "title" | "description" | "tags" | "playlist" | "category" | "day" | "time" | "kids" | "ai">>;
const FIELDS: Record<string, "file" | "title" | "description" | "tags" | "playlist" | "category" | "day" | "time" | "kids" | "ai"> = {
  file: "file", "file name": "file", filename: "file", video: "file", title: "title", description: "description", caption: "description", tags: "tags", playlist: "playlist", category: "category",
  date: "day", day: "day", time: "time", kids: "kids", "made for kids": "kids", ai: "ai", "ai label": "ai", "ai content": "ai",
};
const yesNo = (v: string): Answer | null => (/^(yes|y|on|true)$/i.test(v) ? "yes" : /^(no|n|off|false)$/i.test(v) ? "no" : null);
/** Reads 2026-12-30, 30/12/2026 (day first) and 30 Dec 2026. Null when it isn't one of them. */
export function readDay(v: string): string | null {
  const s = v.trim();
  const m = /^(\d{4})-(\d\d?)-(\d\d?)$/.exec(s);
  const d = /^(\d\d?)[/.-](\d\d?)[/.-](\d{4})$/.exec(s);
  const w = /^(?:[a-z]{3,9},? )?(\d\d?)[ -]([a-z]{3})[a-z]*\.?,?[ -](\d{4})$/i.exec(s);
  const parts = m ? [m[1], m[2], m[3]] : d ? [d[3], d[2], d[1]] : w ? [w[3], String(MONTHS.findIndex((x) => x.toLowerCase() === w[2].toLowerCase()) + 1), w[1]] : null;
  if (!parts) return null;
  const day = `${parts[0]}-${parts[1].padStart(2, "0")}-${parts[2].padStart(2, "0")}`;
  return instant(day, "12:00") === null ? null : day;
}
/** Reads 20:15 and 8:15 PM. */
export function readTime(v: string): string | null {
  const m = /^(\d\d?)[:.](\d\d)(?::\d\d)?\s*([ap])?\.?m?\.?$/i.exec(v.trim()) ?? /^(\d\d?)()\s*([ap])\.?m\.?$/i.exec(v.trim());
  if (!m) return null;
  const half = m[3]?.toLowerCase();
  let h = Number(m[1]);
  if (half && (h < 1 || h > 12)) return null;
  if (half) h = (h % 12) + (half === "p" ? 12 : 0);
  const t = `${String(h).padStart(2, "0")}:${m[2] || "00"}`;
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? t : null;
}
function put(into: Details, field: string, raw: string, bad: (what: string) => void) {
  const v = raw.trim();
  if (!v) return;
  if (field === "day") { const d = readDay(v); if (d) into.day = d; else bad(`the date "${v}"`); }
  else if (field === "time") { const t = readTime(v); if (t) into.time = t; else bad(`the time "${v}"`); }
  else if (field === "kids" || field === "ai") { const a = yesNo(v); if (a) into[field] = a; else bad(`"${v}" for ${field === "kids" ? "made for kids" : "AI"}`); }
  else if (field === "category") { const c = Object.entries(CATEGORIES).find(([, n]) => n.toLowerCase() === v.toLowerCase()); if (c) into.category = c[0]; else bad(`the category "${v}"`); }
  else if (field === "title" || field === "description" || field === "tags" || field === "playlist") into[field] = v;
}

/** A video's text file: lines such as "Title: …" at the top, then the description. "(AI label on)" is a note to whoever posts, not part of the text. */
export function readText(text: string): { details: Details; unread: string[] } {
  const details: Details = {};
  const unread: string[] = [];
  const lines = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n").split("\n");
  while (lines.length) {
    const m = /^([a-z ]{2,14}):\s*(.*)$/i.exec(lines[0].trim());
    const field = m && Object.hasOwn(FIELDS, m[1].toLowerCase()) ? FIELDS[m[1].toLowerCase()] : null;
    if (!lines[0].trim()) { lines.shift(); continue; }
    if (!m || !field) break;
    lines.shift();
    if (field === "description") { lines.unshift(m[2]); break; }
    put(details, field, m[2], (w) => unread.push(w));
  }
  const body = lines.filter((l) => {
    const note = /^\(AI label (on|off)\)$/i.exec(l.trim());
    if (note) details.ai = note[1].toLowerCase() === "on" ? "yes" : "no";
    return !note;
  }).join("\n").trim();
  if (body) details.description = body;
  return { details, unread };
}

/** Cells copied from a spreadsheet, or a .csv file. Cells in quotes may hold several lines. */
export function cells(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  const sep = s.split("\n", 1)[0].includes("\t") ? "\t" : ",";
  const rows: string[][] = [[]];
  let cell = "", quoted = false;
  for (let i = 0; i < s.length; i++) {
    const c = s[i];
    if (quoted) {
      if (c !== '"') cell += c;
      else if (s[i + 1] === '"') { cell += '"'; i++; } else quoted = false;
    } else if (c === '"' && !cell) quoted = true;
    else if (c === sep || c === "\n") { rows.at(-1)!.push(cell); cell = ""; if (c === "\n") rows.push([]); }
    else cell += c;
  }
  rows.at(-1)!.push(cell);
  return rows.filter((r) => r.some((x) => x.trim()));
}

/** Details per file from a pasted table whose first row names the columns. */
export function readTable(text: string): { ok: true; rows: { file: string; details: Details }[]; unread: string[] } | { ok: false; error: string } {
  const [head, ...body] = cells(text);
  const fields = (head ?? []).map((h) => { const k = h.trim().toLowerCase(); return Object.hasOwn(FIELDS, k) ? FIELDS[k] : null; });
  if (!fields.includes("file")) return { ok: false, error: "The first row must name the columns, and one of them must be File." };
  const unread: string[] = [];
  const rows = body.flatMap((r) => {
    const file = (r[fields.indexOf("file")] ?? "").trim();
    if (!file) return [];
    const details: Details = {};
    fields.forEach((f, i) => { if (f && f !== "file") put(details, f, r[i] ?? "", (w) => unread.push(`${w} for ${file}`)); });
    return [{ file, details }];
  });
  return rows.length ? { ok: true, rows, unread } : { ok: false, error: "There are no videos under the first row." };
}
export const sameFile = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase() || base(a.trim()) === b.trim().toLowerCase() || base(b.trim()) === a.trim().toLowerCase();

/** What of the channel's newest videos is the same file or has the same title. The same file never goes up twice; a title can, on purpose. */
export type OnChannel = { id: string; title: string; publishAt: number | null; fileSize: number };
export function findOn(r: Pick<Row, "file" | "title" | "videoId">, there: OnChannel[]): Row["found"] {
  const others = there.filter((v) => v.id !== r.videoId);
  // Two different videos are never the same number of bytes in practice, and YouTube doesn't always keep a file's name.
  const file = others.find((v) => v.fileSize === r.file.size);
  if (file) return { id: file.id, title: file.title, same: "file" };
  const t = r.title.trim().toLowerCase();
  const title = t ? others.find((v) => v.title.trim().toLowerCase() === t) : undefined;
  return title ? { id: title.id, title: title.title, same: "title" } : undefined;
}
