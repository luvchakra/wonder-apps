"use client";

import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ExternalLink, FolderSync, Pause, Play, Video as Film } from "lucide-react";
import { Card, Fold } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";
import { send, wait } from "@/lib/marketing/youtube/keep";
import { failed, gaps, lengthKind, readTime, rowInstant, sayKind, sayTime, subtitleLanguage, type Answer, type Row } from "@/lib/marketing/youtube/list";
import { onOpening } from "@/lib/marketing/youtube/opening";
import { DAY_FULL, fullDays } from "@/lib/marketing/youtube/plan";
import type { Shown } from "@/lib/marketing/youtube/run";
import { Halt, playlists, type Deps } from "@/lib/marketing/youtube/upload";
import type { UploadProps } from "./upload";
import { PagedDays } from "./upload-pages";
import { Again, amber, bad, Choice, Fields, good, ink2, Labelled, LANGS, many, Out, post, QUEUE, studio, YES_NO } from "./upload-parts";

/**
 * The linked Google Drive folder and its timetable. The server keeps both going by itself; here the founder sees what
 * goes public when, changes any detail before it goes up, and can send one at once.
 */
type Item = Shown["rows"][number];
type Files = { name: string; drive: string }[];
const ASK = "Ask me for each video";
const clocks = (s: string) => { const l = s.split(",").filter((t) => t.trim()).map(readTime); return l.length && l.every((t) => t !== null) ? l : null; };
const say12 = (t: string) => { const at = Date.parse(`2026-01-01T${t}:00+05:30`); return sayTime(at).split(", ")[1]; };
const watch = (id: string) => `https://www.youtube.com/watch?v=${id}`;
/** The page looks for news this often after the server was asked for something, and not for ever: the work goes on without it. */
const LOOK_MS = 10_000;
const LOOKS = 36;

type Note = { ok: boolean; text: string } | null;
const Say = ({ note }: { note: Note }) => (note ? <p role={note.ok ? "status" : "alert"} className="text-sm" style={note.ok ? ink2 : bad}>{note.text}</p> : null);

/* What holds for every video in the folder ------------------------------------------------------ */
type Rules = { times: string; kids: Answer; ai: Answer };
const RulesForm = ({ v, set }: { v: Rules; set: (v: Rules) => void }) => (
  <div className="grid gap-4 sm:grid-cols-3">
    <Labelled name="Posting times each day (IST)" hint="For videos whose file gives no time.">{(id) => <input id={id} value={v.times} onChange={(e) => set({ ...v, times: e.target.value })} className={field} style={fieldStyle} />}</Labelled>
    <Choice name="Made for kids, when the file doesn't say" value={v.kids} first={ASK} options={YES_NO} onChange={(k) => set({ ...v, kids: k as Answer })} />
    <Choice name="Realistic AI, when the file doesn't say" value={v.ai} first={ASK} options={YES_NO} onChange={(k) => set({ ...v, ai: k as Answer })} />
  </div>
);
const TIMES = "Write the posting times like 11:00, 18:00.";

const EXAMPLE = `Title: Bedtime takes an hour? Try this tonight
Date: 7 Jan 2027
Time: 8:15 PM
Tags: parenting, bedtime, kids
Playlist: For parents
Made for kids: No
AI: Yes

Everything below the first empty line is the description.`;
export const Format = () => (
  <div className="grid gap-3 text-sm" style={ink2}>
    <p>Make two folders in the linked one, <b>Not live</b> and <b>Live</b>. Put new videos into Not live. Once a video is public, it moves to Live by itself, with its files.</p>
    <p>Give the files of one video the same name:</p>
    <ul className="grid gap-1">
      <li><b>05 bedtime.mp4</b>: the video</li>
      <li><b>05 bedtime.txt</b>: its details</li>
      <li><b>05 bedtime.jpg</b>: its thumbnail, under 2 MB</li>
      <li><b>05 bedtime en.srt</b>: its subtitles, <b>en</b> or <b>hi</b></li>
    </ul>
    <p>The details file looks like this. The title is a must, and so are the last two lines unless you answer them for all videos:</p>
    <pre className="overflow-x-auto whitespace-pre-wrap rounded-lg px-3 py-2 text-xs" style={{ background: "var(--d-card-2)", color: "#fff" }}>{EXAMPLE}</pre>
    <p>One text or thumbnail can serve a short and a wide video: <b>05 bedtime.txt</b> also goes to <b>05 bedtime short.mp4</b> and <b>05 bedtime wide.mp4</b>. The second then goes out 15 minutes after the first.</p>
    <p>A folder or a .zip for each video works too; its files then need no matching names. So does one <b>.csv</b> table for many videos, with a <b>File</b> column.</p>
    <p>Anything with <b>not for posting</b> in its name, or in a folder with those words, is left alone. Videos in a folder with <b>on hold</b> in its name are shown here, but aren&apos;t posted.</p>
  </div>
);

/* Linking ---------------------------------------------------------------------------------------- */
function Link({ channel, data, act, note }: { channel: string; data: Shown; act: (body: object, done?: string) => Promise<boolean>; note: Note }) {
  const [folder, setFolder] = useState("");
  const [rules, setRules] = useState<Rules>({ times: "11:00, 18:00", kids: "", ai: "" });
  const [msg, setMsg] = useState<Note>(null);
  const [busy, setBusy] = useState(false);
  const [newKey, setNewKey] = useState(false);
  const run = async (body: object) => { setBusy(true); setMsg(null); await act(body); setBusy(false); };
  const key = (
    <Labelled name="The .json file that Google downloaded" hint="It goes to our server encrypted. Delete the download afterwards.">
      {(id) => <input id={id} type="file" accept=".json,application/json" disabled={busy} className="block w-full text-xs" onChange={(e) => {
        const f = e.target.files?.[0];
        e.target.value = "";
        if (f) void f.text().then((file) => run({ action: "reader", file })).then(() => setNewKey(false));
      }} />}
    </Labelled>
  );
  return (
    <Card title="Link a Google Drive folder" hint="Once. After that, videos put into the folder go to YouTube by themselves, with the PC off.">
      <ol className="grid list-decimal gap-5 pl-5 text-sm" style={ink2}>
        <li>
          {data.reader && !newKey ? <>The helper is ready. <button type="button" className="underline underline-offset-2" onClick={() => setNewKey(true)}>Use another key</button></> : (
            <div className="grid gap-3">
              <p>Make a helper, a Google account of its own that sees only what you share with it. Open <Out href="https://console.cloud.google.com/iam-admin/serviceaccounts/create">Create service account</Out> in the project of your YouTube connection, type <b>helper</b> as its name, and press <b>Create and continue</b>, <b>Continue</b> and <b>Done</b>.</p>
              <p>Click its address in the list, open <b>Keys</b>, and press <b>Add key</b>, <b>Create new key</b>, <b>JSON</b>, <b>Create</b>. Then choose the downloaded file here.</p>
              {key}
            </div>
          )}
        </li>
        <li style={data.reader ? undefined : soft}>
          In Google Drive, right-click your folder, choose <b>Share</b>, and add this address as <b>Editor</b>. It then sees this folder and nothing else of yours.
          {data.reader ? <code className="mt-1 block select-all break-all rounded-lg px-3 py-2 text-xs" style={{ background: "var(--d-card-2)", color: "#fff" }}>{data.reader}</code> : " The address appears here after step 1."}
        </li>
        <li style={data.reader ? undefined : soft}>
          Open the folder and paste its address from the top of the browser.
          <form className="mt-3 grid gap-4" onSubmit={(e) => {
            e.preventDefault();
            const times = clocks(rules.times);
            if (!times) return setMsg({ ok: false, text: TIMES });
            void run({ action: "link", channel, folder, times, kids: rules.kids, ai: rules.ai });
          }}>
            <Labelled name="Folder address">{(id) => <input id={id} value={folder} onChange={(e) => setFolder(e.target.value)} placeholder="https://drive.google.com/drive/folders/…" className={field} style={fieldStyle} />}</Labelled>
            <RulesForm v={rules} set={setRules} />
            <div><button disabled={busy || !data.reader || !folder.trim()} className={btn} style={solid}><FolderSync className="size-4" aria-hidden />Link the folder</button></div>
          </form>
        </li>
      </ol>
      <div className="mt-4 grid gap-2"><Say note={msg ?? note} /></div>
      <div className="mt-4"><Fold title="How to name the files" value="With an example"><Format /></Fold></div>
    </Card>
  );
}

/* One video ------------------------------------------------------------------------------------- */
const asRow = (r: Item): Row => ({ ...r, subtitles: r.subtitles as Row["subtitles"] });
/** What the editor is about. A reading that brings only the video's shape or length leaves what is being typed. */
const content = (r: Item) => JSON.stringify({ ...r, version: 0, shape: null });
const KEYS = ["title", "description", "tags", "category", "playlist", "day", "time", "hold", "kids", "ai", "again"] as const;

function Editor({ r, channel, lists, act, close }: { r: Item; channel: string; lists: string[]; act: (body: object, done?: string) => Promise<boolean>; close: () => void }) {
  const [draft, setDraft] = useState<Row>(() => asRow(r));
  const [files, setFiles] = useState<{ pictures: Files; subtitles: Files } | null>(null);
  const [picture, setPicture] = useState<string>("same");
  const [subs, setSubs] = useState<string>("same");
  const [text, setText] = useState<{ was: string; is: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [lost, setLost] = useState("");
  const up = !!r.videoId;
  const get = async <T,>(query: string): Promise<T | null> => {
    const res = await fetch(`${QUEUE}?channel=${channel}&${query}`, { cache: "no-store" }).catch(() => null);
    const body = (await res?.json().catch(() => null)) as (T & { ok: boolean; error?: string }) | null;
    if (res?.ok && body?.ok) return body;
    setLost(body?.error ?? "Google Drive didn't answer. Try again.");
    return null;
  };
  const pick = (list: Files, v: string) => list.find((f) => f.drive === v);
  async function save() {
    const patch: Record<string, unknown> = Object.fromEntries(KEYS.filter((k) => draft[k] !== r[k]).map((k) => [k, draft[k]]));
    if (picture !== "same") patch.picture = picture ? pick(files!.pictures, picture) ?? null : null;
    const lang = draft.subtitles?.lang ?? "en";
    if (text && text.is !== text.was) patch.subtitles = { name: r.subtitles?.name ?? "Typed here", text: text.is, lang };
    else if (subs !== "same") { const f = subs ? pick(files!.subtitles, subs) : null; patch.subtitles = f ? { ...f, lang: subtitleLanguage(f.name) } : null; }
    else if (r.subtitles && lang !== r.subtitles.lang) {
      const t = await get<{ text: string }>(`file=${r.id}&what=subtitles`);
      if (!t) return;
      patch.subtitles = { name: r.subtitles.name, text: t.text, lang };
    }
    if (!Object.keys(patch).length) return close();
    setBusy(true);
    if (await act({ action: "save", id: r.id, version: r.version, patch }, up ? "Changed on YouTube." : "Saved.")) close();
    setBusy(false);
  }
  const choose = (name: string, value: string, set: (v: string) => void, now: string | undefined, list: Files | undefined, disabled: boolean) => (
    <Labelled name={name} hint={files ? "Files in the linked folder." : undefined}>
      {(id) => (
        <select id={id} value={value} disabled={disabled} className={field} style={fieldStyle} onFocus={() => { if (!files) void get<{ pictures: Files; subtitles: Files }>("choices=1").then((f) => f && setFiles(f)); }} onChange={(e) => set(e.target.value)}>
          <option value="same">{now ?? "None"}</option>
          {now ? <option value="">Leave it out</option> : null}
          {(list ?? []).filter((f) => f.name !== now).map((f) => <option key={f.drive} value={f.drive}>{f.name}</option>)}
          {files ? null : <option disabled>Reading the folder…</option>}
        </select>
      )}
    </Labelled>
  );
  return (
    <form className="grid grid-cols-1 gap-4 pb-5 pt-3" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <p className="text-sm" style={ink2}>{sayKind(r.shape).why}. <span style={soft}>Read from the video; YouTube decides by itself.</span></p>
      {r.found ? <Again found={r.found} value={draft.again} disabled={busy} onChange={(again) => setDraft({ ...draft, again })} /> : null}
      <Fields r={draft} fixed={busy} lists={lists} playlistFixed={busy} holdable={!up} timeHint={r.slot ? "Given by the timetable. Set your own to fix it." : up ? undefined : "Empty both for the next free time."} change={(p) => setDraft({ ...draft, ...p })} attach={<>
        {choose("Thumbnail", picture, setPicture, r.picture?.name, files?.pictures, busy)}
        {choose("Subtitles", subs, setSubs, r.subtitles?.name, files?.subtitles, busy || up)}
        {r.subtitles && !up ? <Choice name="Subtitles are in" value={draft.subtitles?.lang ?? "en"} disabled={busy} options={LANGS} onChange={(lang) => setDraft({ ...draft, subtitles: { ...draft.subtitles!, lang } })} /> : null}
      </>} />
      {r.subtitles && !up && subs === "same" ? (text
        ? <Labelled name="The subtitles' words" hint="Keep the numbers and times as they are.">{(id) => <textarea id={id} rows={8} value={text.is} disabled={busy} onChange={(e) => setText({ ...text, is: e.target.value })} className={`${field} font-mono`} style={fieldStyle} />}</Labelled>
        : <div><button type="button" disabled={busy} className="text-sm underline underline-offset-2" onClick={() => void get<{ text: string }>(`file=${r.id}&what=subtitles`).then((t) => t && setText({ was: t.text, is: t.text }))}>Edit the subtitles&apos; words</button></div>) : null}
      {lost ? <p role="alert" className="text-sm" style={bad}>{lost}</p> : null}
      <div className="flex flex-wrap items-center gap-3">
        <button disabled={busy} className={btn} style={solid}>{busy ? "Saving…" : up ? "Save on YouTube" : "Save"}</button>
        <button type="button" disabled={busy} className={btn} style={outline} onClick={close}>Cancel</button>
        {!up ? <button type="button" disabled={busy} className="text-sm underline underline-offset-2" style={soft} onClick={() => void act({ action: "skip", id: r.id, version: r.version, skip: true }, "It won't be posted.")}>Don&apos;t post this video</button> : null}
      </div>
    </form>
  );
}

function state(r: Item): { text: string; style: { color: string } } | null {
  if (r.held && !r.videoId && !r.upload) return { text: "On hold", style: amber };
  if (r.now) return { text: r.upload ? "Uploading now" : "Goes up now", style: good };
  if (r.videoId) return failed(r).length || r.problem ? { text: "On YouTube, check it", style: amber } : { text: r.hold ? "On YouTube, private" : `On YouTube, public at its time${r.late ? `. Moved from ${sayTime(r.late)}` : ""}`, style: good };
  if (r.upload) return { text: "Uploading", style: ink2 };
  if (r.late) return { text: `Moved from ${sayTime(r.late)}`, style: amber };
  return null;
}

/** Short or Long video, in words. */
const Kind = ({ r }: { r: Item }) => <span className="inline-block whitespace-nowrap rounded border px-1.5 text-xs" style={{ borderColor: "var(--d-line)", ...(lengthKind(r.shape) ? ink2 : soft) }}>{sayKind(r.shape).label}</span>;
/** A picture in the video's own shape, in a column that is as wide for every row. Without one, a quiet place for it. */
const Picture = ({ r, src, lost }: { r: Item; src: string | null; lost: () => void }) => (
  <span className="flex w-20 shrink-0 justify-center">
    <span className={`flex items-center justify-center overflow-hidden rounded ${lengthKind(r.shape) === "short" ? "aspect-[9/16] h-20" : "aspect-video w-20"}`} style={{ background: "var(--d-card-2)", ...soft }}>
      {/* eslint-disable-next-line @next/next/no-img-element -- a private picture from the founder's own folder */}
      {src ? <img key={src} src={src} alt="" loading="lazy" decoding="async" onError={lost} className="size-full object-contain" /> : <Film className="size-5" aria-hidden />}
    </span>
  </span>
);

function Video({ r, hidden, channel, held, lists, act }: { r: Item; hidden?: boolean; channel: string; held: boolean; lists: string[]; act: (body: object, done?: string) => Promise<boolean> }) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const at = rowInstant(asRow(r));
  const st = state(r);
  const why = r.videoId ? [] : gaps(asRow(r));
  const name = r.title.trim() || r.file.name;
  const [lost, setLost] = useState("");
  // The address changes with the video or its picture, so the browser never shows an old one.
  const from = `${QUEUE}?channel=${channel}&file=${r.id}`;
  const src = r.picture ? `${from}&what=picture&n=${encodeURIComponent(r.picture.name)}` : r.preview ? `${from}&what=preview&v=${encodeURIComponent(r.print)}` : null;
  const seen = !!src && lost !== src;
  const parts = [r.picture ? (seen ? null : "its thumbnail can't be shown now") : seen ? "preview only, no thumbnail" : "no picture yet, no thumbnail", r.subtitles ? "subtitles" : null, r.playlist || null].filter(Boolean);
  // Someone else may still post what is on hold.
  const can = !r.now && !r.upload && (r.videoId ? !r.hold : !why.length && !r.held);
  async function go() {
    if (!window.confirm(r.videoId ? `Make "${name}" public now?` : `Upload "${name}" and make it public now? It then leaves the timetable.`)) return;
    setBusy(true);
    await act({ action: "now", id: r.id, version: r.version }, r.videoId ? "It is public now." : "It goes up now and is public as soon as it has arrived. You can close this page.");
    setBusy(false);
  }
  return (
    <li id={`planned-${r.id}`} hidden={hidden} className="@container border-t py-3" style={{ borderColor: "var(--d-line)" }}>
      <div className="grid grid-cols-[5rem_minmax(0,1fr)] items-center gap-x-4 gap-y-2 @xl:grid-cols-[5rem_5rem_minmax(0,1fr)_auto]">
        <span className="col-span-2 text-sm @xl:col-span-1 tabular-nums" style={{ color: "#fff" }}>{r.now ? "Now" : r.hold ? "Private" : at ? say12(r.time) : "No time"}</span>
        {/* Only for rows on the open page: the others don't ask for theirs. */}
        <Picture r={r} src={seen && !hidden ? src : null} lost={() => setLost(src!)} />
        <span className="min-w-0">
          <span className="block break-words text-sm font-medium" style={{ color: "#fff" }}>{name}</span>
          <span className="block break-words text-xs" style={soft}><Kind r={r} /> {[r.file.name, ...parts].join(" · ")}</span>
          {st ? <span className="block text-xs" style={st.style}>{st.text}</span> : null}
        </span>
        <span className="col-span-2 flex flex-wrap gap-2 empty:hidden @xl:col-span-1">
          {!r.upload || r.videoId ? <button type="button" aria-expanded={open} className={`${btn} !min-h-11`} style={outline} onClick={() => setOpen(!open)}>Edit</button> : null}
          {can ? <button type="button" disabled={busy || held} className={`${btn} !min-h-11`} style={outline} onClick={() => void go()}>{r.videoId ? "Publish now" : "Upload now"}</button> : null}
          {r.now && !r.upload ? <button type="button" className={`${btn} !min-h-11`} style={outline} onClick={() => void act({ action: "wait", id: r.id, version: r.version }, "Back on the timetable.")}>Not now</button> : null}
        </span>
      </div>
      {r.problem || why.length || failed(asRow(r)).length ? (
        <div className="mt-2 grid gap-1 text-sm" style={amber}>
          {r.problem ? <p>{r.problem}</p> : null}
          {why.map((w) => <p key={w}>{w}.</p>)}
          {failed(asRow(r)).map((w) => <p key={w}>{w}. <button type="button" className="underline underline-offset-2" onClick={() => void act({ action: "extras", id: r.id, version: r.version }, "It is tried again now.")}>Try again</button></p>)}
          {r.videoId ? <p><Out href={studio(r.videoId)}>Open in YouTube Studio</Out></p> : null}
        </div>
      ) : null}
      {open ? <Editor key={content(r)} r={r} channel={channel} lists={lists} act={act} close={() => setOpen(false)} /> : null}
    </li>
  );
}

/* The page ---------------------------------------------------------------------------------------- */
export function FolderList({ channel, title, held, hours }: { channel: string; title: string; held: boolean; hours: UploadProps["hours"] }) {
  const [data, setData] = useState<Shown | null>(null);
  const [lists, setLists] = useState<string[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState<Note>(null);
  const [looks, setLooks] = useState(0);
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState(false);
  const asked = useRef(false);
  const [rules, setRules] = useState<Rules | null>(null);
  const token = useRef<{ value: string; until: number } | null>(null);
  const [deps] = useState<Deps>(() => ({
    net: send, wait, now: () => Date.now(),
    token: async (fresh) => {
      if (!fresh && token.current && token.current.until > Date.now()) return token.current.value;
      const r = await post({ action: "token", channel });
      if (!r.ok || !r.token) throw new Halt(r.error ?? "The connection to YouTube didn't answer.");
      token.current = { value: r.token, until: Date.now() + 300_000 };
      return r.token;
    },
  }));
  const load = useCallback(async (): Promise<Shown | null> => {
    try {
      const res = await fetch(`${QUEUE}?channel=${channel}`, { cache: "no-store" });
      const body = (await res.json()) as Shown & { ok: boolean; error?: string };
      if (!res.ok) throw new Error(body.error);
      setData(body);
      setNow(Date.now());
      return body;
    } catch (e) {
      setNote({ ok: false, text: e instanceof Error && e.message ? e.message : "The timetable couldn't be read. Reload the page." });
      return null;
    }
  }, [channel]);
  useEffect(() => {
    let gone = false;
    void onOpening({
      load, gone: () => gone, front: () => document.visibilityState === "visible",
      change: () => new Promise((done) => document.addEventListener("visibilitychange", () => done(), { once: true })),
      read: async () => {
        if (asked.current) return;
        asked.current = true;
        setReading(true);
        const r = await post({ action: "read", channel }, QUEUE);
        await load();
        setReading(false);
        if (!r.ok) setNote({ ok: false, text: `The folder couldn't be read just now. ${r.error ?? "Try again."}` });
      },
    });
    const clock = setInterval(() => setNow(Date.now()), 60_000);
    return () => { gone = true; clearInterval(clock); };
  }, [channel, load]);
  const ready = !!data;
  useEffect(() => {
    if (!ready || held) return;
    let gone = false;
    void playlists(deps).catch(() => []).then((l) => { if (!gone) setLists(l.map((x) => x.title)); });
    return () => { gone = true; };
  }, [deps, held, ready]);
  useEffect(() => {
    if (looks <= 0) return;
    const t = setTimeout(() => { if (document.visibilityState === "visible") void load(); setLooks((n) => n - 1); }, LOOK_MS);
    return () => clearTimeout(t);
  }, [looks, load]);

  /** Asks the server for something, then shows what it made of it. */
  const act = useCallback(async (body: object, done?: string): Promise<boolean> => {
    setNote(null);
    const r = await post(body, QUEUE);
    await load();
    setNote(r.ok ? (done ? { ok: true, text: done } : null) : { ok: false, text: r.error ?? "That didn't work. Try again." });
    if (r.ok) setLooks(LOOKS);
    return r.ok;
  }, [load]);

  const groups = useMemo(() => {
    const rows = data?.rows ?? [];
    const at = (r: Item) => rowInstant(asRow(r)) ?? (r.now ? 0 : Infinity);
    const posted = (r: Item) => !!r.videoId && !r.now && (r.hold || at(r) <= now);
    const open = rows.filter((r) => !r.skip && !posted(r));
    const stuck = open.filter((r) => !r.videoId && !r.upload && (r.problem || gaps(asRow(r)).length));
    const plan = open.filter((r) => !stuck.includes(r)).sort((a, b) => at(a) - at(b));
    const days = new Map<string, Item[]>();
    for (const r of plan) { const k = r.now ? "Now" : r.hold ? "Private, no date" : at(r) === Infinity ? "Waits for a free time" : sayTime(at(r)).split(", ")[0]; days.set(k, [...(days.get(k) ?? []), r]); }
    return { stuck, plan, days: [...days], posted: rows.filter((r) => !r.skip && posted(r)).sort((a, b) => at(b) - at(a)), skipped: rows.filter((r) => r.skip) };
  }, [data, now]);

  if (!data) return note ? <Say note={note} /> : <p role="status" className="text-sm" style={soft}>Reading the timetable…</p>;
  const f = data.folder;
  if (!f) return <Link channel={channel} data={data} act={act} note={note} />;
  const video = (r: Item, hidden = false): ReactNode => <Video key={r.id} r={r} hidden={hidden} channel={channel} held={held} lists={lists} act={act} />;
  const { stuck, plan, days, posted, skipped } = groups;
  const full = fullDays(plan.map(asRow));
  const outside = plan.filter((r) => !r.videoId && !r.hold && !r.now && (r.time < hours.from || r.time > hours.to)).length;
  const onHold = plan.filter((r) => r.held && !r.videoId && !r.upload).length;
  const next = plan.find((r) => !r.now && !r.hold && !r.held && r.time);
  const v = rules ?? { times: f.times.join(", "), kids: f.kids, ai: f.ai };
  const press = async (body: object, done?: string) => { setBusy(true); await act(body, done); setBusy(false); };
  return (
    <>
      <Card title="Linked folder">
        <div className="flex flex-wrap items-center gap-3">
          <a href={`https://drive.google.com/drive/folders/${f.id}`} target="_blank" rel="noreferrer" className="min-w-0 break-words text-sm font-medium underline underline-offset-2">{f.name}<ExternalLink className="ml-1 inline size-3" aria-hidden /></a>
          <button type="button" disabled={busy} className={btn} style={f.paused ? solid : outline} onClick={() => void press({ action: "pause", channel, paused: !f.paused }, f.paused ? "It goes on." : "Paused.")}>{f.paused ? <><Play className="size-4" aria-hidden />Go on</> : <><Pause className="size-4" aria-hidden />Pause everything</>}</button>
          <button type="button" disabled={busy} className={btn} style={outline} onClick={() => void press({ action: "look", channel }, "Looking in the folder. New videos appear here in a moment.")}><FolderSync className="size-4" aria-hidden />Look for new videos</button>
        </div>
        <p className="mt-3 max-w-2xl text-sm" style={f.paused ? amber : ink2}>
          {f.paused ? "Paused: nothing goes up from this folder until you press Go on. A video that is on YouTube already still goes public at its time."
            : `The server looks here every two hours${f.read ? `, last on ${sayTime(f.read)}` : ""}. Each video goes up at most 6 hours before its time, stays private, and is public at its time, with the PC off.${f.moves ? " Then it moves from Not live to Live." : ""}`}
        </p>
        {data.problem ? <p role="status" className="mt-2 text-sm" style={amber}>{data.problem}{data.until ? ` Next try: after ${sayTime(data.until)}.` : ""}</p> : null}
        {f.notes.length ? <ul className="mt-2 grid gap-1 text-sm" style={amber}>{f.notes.map((n) => <li key={n}>{n}</li>)}</ul> : null}
        <div className="mt-3"><Say note={note} /></div>
        <div className="mt-3">
          <Fold title="Posting times and answers for all" value={f.times.map(say12).join(", ")}>
            <form className="grid gap-4" onSubmit={(e) => {
              e.preventDefault();
              const times = clocks(v.times);
              if (!times) return setNote({ ok: false, text: TIMES });
              void press({ action: "settings", channel, times, kids: v.kids, ai: v.ai }, "Saved.").then(() => setRules(null));
            }}>
              <RulesForm v={v} set={setRules} />
              <p className="text-xs" style={soft}>Made for kids and AI content are your statements to YouTube. Without an answer in the file or here, a video waits for yours.</p>
              <div className="flex flex-wrap items-center gap-4">
                <button disabled={busy} className={btn} style={outline}>Save</button>
                <button type="button" disabled={busy} className="text-sm underline underline-offset-2" style={soft} onClick={() => { if (window.confirm(`Unlink ${f.name}? Nothing more goes up from it. Videos on YouTube stay as they are.`)) void press({ action: "unlink", channel }, "Unlinked."); }}>Unlink this folder</button>
              </div>
            </form>
          </Fold>
          <Fold title="How to name the files" value="With an example"><Format /></Fold>
        </div>
      </Card>

      {stuck.length ? (
        <section className="dash-card px-5 py-5 sm:px-6" aria-label="Needs you">
          <h2 className="text-base font-semibold" style={amber}>{many(stuck.length)} {stuck.length === 1 ? "waits" : "wait"} for something</h2>
          <ul className="mt-3">{stuck.map((r) => video(r))}</ul>
        </section>
      ) : null}

      <section className="dash-card px-5 py-5 sm:px-6" aria-label="Timetable">
        <h2 className="text-base font-semibold">Timetable</h2>
        <p className="mt-1 text-sm" style={ink2}>{plan.length ? `${many(plan.length)} to ${title}${next ? `, next on ${sayTime(rowInstant(asRow(next))!)}` : ""}. Times are IST.` : "Nothing is planned. Put a video into the folder, and it appears here."}</p>
        <p role="status" className="mt-1 text-xs" style={soft}>{reading ? "Reading the folder again…" : f.read ? `Folder last read on ${sayTime(f.read)}.` : "The folder hasn't been read yet."}</p>
        {onHold ? <p className="mt-2 text-sm" style={amber}>{many(onHold)} {onHold === 1 ? "is" : "are"} on hold and won&apos;t go up. To release {onHold === 1 ? "it" : "them"}, take {onHold === 1 ? "it" : "them"} out of the folder On hold in Google Drive, then press Look for new videos.</p> : null}
        {full.map((d) => <p key={d.day} className="mt-2 text-sm" style={amber}>{d.count} videos on {sayTime(Date.parse(`${d.day}T12:00:00+05:30`)).split(", ")[0]}. More than {DAY_FULL} on one day may meet the channel&apos;s daily limit, and those left over go out late.</p>)}
        {outside ? <p className="mt-2 text-sm" style={amber}>{many(outside)} {outside === 1 ? "is" : "are"} outside your posting hours, {hours.from} to {hours.to}.</p> : null}
        <PagedDays days={days} video={video} />
      </section>

      <section className="dash-card px-5 sm:px-6" aria-label="Published">
        <Fold title="Published" value={posted.length || "None yet"}>
          <ul className="grid gap-3 text-sm">{posted.slice(0, 100).map((r) => (
            <li key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
              <span className="min-w-0 break-words"><Out href={r.hold ? studio(r.videoId!) : watch(r.videoId!)}>{r.title || r.file.name}</Out>{lengthKind(r.shape) ? <> <Kind r={r} /></> : null}{r.problem || failed(asRow(r)).length ? <span className="block text-xs" style={amber}>{[r.problem, ...failed(asRow(r))].filter(Boolean).join(". ")}</span> : null}</span>
              <span className="shrink-0" style={soft}>{r.hold ? "Private" : sayTime(rowInstant(asRow(r))!)}</span>
            </li>
          ))}</ul>
        </Fold>
        {skipped.length ? (
          <Fold title="Not to be posted" value={skipped.length}>
            <ul className="grid gap-3 text-sm">{skipped.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1">
                <span className="min-w-0 break-words">{r.title || r.file.name}{r.found ? <span className="block text-xs" style={soft}>It is on the channel already.</span> : null}</span>
                {r.found?.same === "file" ? null : <button type="button" disabled={busy} className="underline underline-offset-2" onClick={() => void press({ action: "skip", id: r.id, version: r.version, skip: false }, "Back on the timetable.")}>Post it after all</button>}
              </li>
            ))}</ul>
          </Fold>
        ) : null}
      </section>
    </>
  );
}
