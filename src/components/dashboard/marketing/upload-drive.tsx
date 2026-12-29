"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { HardDrive } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { btn, outline, soft, solid } from "@/components/dashboard/plans/client";
import { send, wait } from "@/lib/marketing/youtube/keep";
import { failed, findOn, missing, owed, rowInstant, sayTime, type OnChannel, type Row } from "@/lib/marketing/youtube/list";
import type { Shown } from "@/lib/marketing/youtube/run";
import { Halt, onChannel, playlists, type Deps } from "@/lib/marketing/youtube/upload";
import type { UploadProps } from "./upload";
import { amber, bad, Bulk, good, ink2, many, post, QUEUE, VideoRow, type Part } from "./upload-parts";

/**
 * The list that the server works through: videos chosen in Google Drive. What is typed is saved a moment later. Once
 * started, nothing here has to stay open.
 */
type Item = Row & { id: string; version: number };
const WORDS = ["title", "description", "tags", "category", "playlist", "day", "time", "hold", "kids", "ai", "again"] as const;
type Words = Partial<Pick<Row, (typeof WORDS)[number]>> & { lang?: string };

const PROBLEMS: Record<string, string> = {
  nofiles: "No files were chosen, so nothing was added.",
  permission: "Google didn't give access to the files. Choose them again and allow it.",
  drive: "Google Drive API isn't switched on in your Google project yet. Switch it on, wait a minute, then choose the files again.",
  client: "Google doesn't know this connection any more. Connect the channel again.",
  saved: "The files couldn't be added. Choose them again: none is added twice.",
};
/** The page looks for news this often after a start, and not for ever: the uploads go on without it. */
const LOOK_MS = 15_000;
const LOOKS = 40;

export function DriveList({ channel, title, held, hours, picked, problem }: { channel: string; title: string; held: boolean; hours: UploadProps["hours"]; picked: UploadProps["picked"]; problem?: string }) {
  const [data, setData] = useState<Shown | null>(null);
  const [typed, setTyped] = useState<Record<string, Words>>({});
  const [there, setThere] = useState<OnChannel[]>([]);
  const [lists, setLists] = useState<{ id: string; title: string }[]>([]);
  const [now, setNow] = useState(() => Date.now());
  const [busy, setBusy] = useState(false);
  const [looks, setLooks] = useState(0);
  const [note, setNote] = useState<{ ok: boolean; text: string }[]>(() =>
    picked === "problem" ? [{ ok: false, text: PROBLEMS[problem ?? ""] ?? "Google didn't finish. Choose the files again." }]
      : picked ? [
          { ok: true, text: `${many(picked.added)} added from Google Drive.` },
          ...(picked.again ? [{ ok: true, text: `${many(picked.again)} ${picked.again === 1 ? "was" : "were"} on the list already.` }] : []),
          ...(picked.other ? [{ ok: false, text: `${many(picked.other, "file")} not used: no video on the list has that name, or it isn't a video, picture, subtitles or text file.` }] : []),
        ] : []);
  const latest = useRef<{ data: Shown | null; typed: Record<string, Words> }>({ data: null, typed: {} });
  const saving = useRef<Promise<boolean>>(Promise.resolve(true));
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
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

  const load = useCallback(async (): Promise<boolean> => {
    try {
      const res = await fetch(`${QUEUE}?channel=${channel}`, { cache: "no-store" });
      const body = (await res.json()) as Shown & { ok: boolean; error?: string };
      if (!res.ok) throw new Error(body.error);
      latest.current.data = body;
      setData(body);
      setNow(Date.now());
      return true;
    } catch (e) {
      setNote([{ ok: false, text: e instanceof Error && e.message ? e.message : "The list couldn't be read. Reload the page." }]);
      return false;
    }
  }, [channel]);

  /** Saves what was typed so far. One save at a time; what is typed meanwhile goes with the next. */
  const flush = useCallback((): Promise<boolean> => {
    if (timer.current) clearTimeout(timer.current);
    saving.current = saving.current.then(async () => {
      const sent = latest.current.typed;
      const rows = Object.entries(sent).flatMap(([id, patch]) => { const i = latest.current.data?.rows.find((x) => x.id === id); return i && Object.keys(patch).length ? [{ id, version: i.version, patch }] : []; });
      if (!rows.length) return true;
      const r = await post({ action: "save", rows }, QUEUE);
      if (!r.ok) { setNote([{ ok: false, text: r.error ?? "That wasn't saved. Try again." }]); return false; }
      if (!(await load())) return false;
      latest.current.typed = Object.fromEntries(Object.entries(latest.current.typed).map(([id, p]) => [id, Object.fromEntries(Object.entries(p).filter(([k, v]) => sent[id]?.[k as keyof Words] !== v)) as Words]).filter(([, p]) => Object.keys(p).length));
      setTyped(latest.current.typed);
      return true;
    });
    return saving.current;
  }, [load]);

  const put = useCallback((rows: Item[]) => {
    const next = { ...latest.current.typed };
    for (const r of rows) {
      const old = latest.current.data?.rows.find((x) => x.id === r.id) as Item | undefined;
      if (!old) continue;
      const patch: Words = Object.fromEntries(WORDS.filter((k) => r[k] !== old[k]).map((k) => [k, r[k]]));
      if (r.subtitles && r.subtitles.lang !== old.subtitles?.lang) patch.lang = r.subtitles.lang;
      next[r.id] = patch;
    }
    latest.current.typed = next;
    setTyped(next);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => void flush(), 900);
  }, [flush]);

  useEffect(() => {
    let gone = false;
    // What was just added is said once, not again after a reload.
    window.history.replaceState(window.history.state, "", `${window.location.pathname}?channel=${channel}`);
    void (async () => {
      if (!(await load()) || gone || held) return;
      try {
        const seen = await onChannel(deps, channel);
        const l = await playlists(deps);
        if (!gone) { setThere(seen); setLists(l); }
      } catch (e) {
        if (!gone) setNote((n) => [...n, { ok: false, text: e instanceof Error ? e.message : "The channel couldn't be read." }]);
      }
    })();
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    const leave = (e: BeforeUnloadEvent) => { if (Object.keys(latest.current.typed).length) e.preventDefault(); };
    window.addEventListener("beforeunload", leave);
    return () => { gone = true; clearInterval(clock); window.removeEventListener("beforeunload", leave); };
  }, [channel, deps, held, load]);

  const all = useMemo<Item[]>(() => {
    const rows = (data?.rows ?? []) as Item[];
    // The server doesn't tell a file's place in Drive; that it is one is enough for the list.
    const drive = { id: "", type: "", check: "", account: "" };
    const mine = new Set(rows.flatMap((r) => r.videoId ?? []));
    const others = there.filter((v) => !mine.has(v.id));
    return rows.map((r) => {
      const { lang, ...words } = typed[r.id] ?? {};
      const x: Item = { ...r, ...words, drive, ...(lang && r.subtitles ? { subtitles: { ...r.subtitles, lang } } : {}) };
      return x.videoId ? x : { ...x, found: findOn(x, others) };
    });
  }, [data, typed, there]);
  const going = all.filter((r) => r.go);
  const uploading = going.length > 0;
  useEffect(() => {
    if (!uploading || looks <= 0) return;
    const t = setTimeout(() => { if (document.visibilityState === "visible") void load(); setLooks((n) => n - 1); }, LOOK_MS);
    return () => clearTimeout(t);
  }, [uploading, looks, load]);

  async function choose() {
    setBusy(true);
    if (!(await flush())) return setBusy(false);
    const r = await post({ action: "pick", channel });
    if (r.ok && r.url) return window.location.assign(r.url);
    setBusy(false);
    setNote([{ ok: false, text: r.error ?? "That didn't work. Try again." }]);
  }
  /** Saves, then asks the server for something, then shows what it made of it. */
  async function ask(what: () => object, done?: string) {
    setBusy(true);
    setNote([]);
    if (await flush()) {
      const r = await post(what(), QUEUE);
      await load();
      setNote(r.ok ? (done ? [{ ok: true, text: done }] : []) : [{ ok: false, text: r.error ?? "That didn't work. Try again." }]);
    }
    setBusy(false);
  }

  const say = <div className="mt-3 grid gap-1 text-sm">{note.map((n, i) => <p key={i} role={n.ok ? "status" : "alert"} style={n.ok ? ink2 : bad}>{n.text}</p>)}</div>;
  if (!data) return note.length ? say : <p role="status" className="text-sm" style={soft}>Reading the list…</p>;
  const editable = all.filter((r) => !r.go && !r.videoId && !r.upload);
  const ready = all.filter((r) => !r.go && (r.videoId ? owed(r) : !missing(r, now).length));
  const dated = [...going, ...ready].filter((r) => !r.videoId).flatMap((r) => rowInstant(r) ?? []).sort((a, b) => a - b);
  const finished = all.filter((r) => r.videoId && !r.go && !owed(r) && !r.problem && !failed(r).length);
  const outside = ready.filter((r) => !r.videoId && !r.hold && (r.time < hours.from || r.time > hours.to)).length;
  const last = [...ready, ...going].filter((r) => !r.videoId).length;
  return (
    <>
      <Card title="Videos in Google Drive" hint="Choose the videos on Google's page, and with them their thumbnails (.jpg, .png), subtitles (.srt) and descriptions (.txt). Each goes to the video it is named after.">
        <button type="button" disabled={busy || held} className={btn} style={all.length ? outline : solid} onClick={() => void choose()}><HardDrive className="size-4" aria-hidden />Choose from Google Drive</button>
        <p className="mt-3 max-w-2xl text-xs" style={soft}>Use the Google account that made the YouTube connection. Files in another account must be shared with it first. This page can then read only the files you choose, and our server keeps that permission and the one for the channel, encrypted, until you disconnect the channel.</p>
        {editable.length ? <Bulk rows={editable} taken={[...there.flatMap((v) => (v.publishAt && v.publishAt > now ? [v.publishAt] : [])), ...going.flatMap((r) => rowInstant(r) ?? [])]} lists={lists} locked={busy} now={deps.now} put={(l) => put(l as Item[])} say={setNote} /> : null}
      </Card>
      {all.length ? (
        <section className="dash-card px-5 py-5 sm:px-6" aria-label="List of videos">
          <div className="flex flex-wrap items-center gap-3">
            {ready.length || !going.length ? <button type="button" disabled={busy || held || !ready.length} className={btn} style={solid} onClick={() => { setLooks(LOOKS); void ask(() => ({ action: "start", channel, ids: ready.map((r) => r.id) })); }}>{!ready.length ? "Upload" : ready.every((r) => r.videoId) ? "Add the missing parts" : `Upload ${many(ready.length)}`}</button> : null}
            {going.length ? <button type="button" disabled={busy} className={btn} style={outline} onClick={() => void ask(() => ({ action: "back", ids: going.map((r) => r.id) }), "Taken back. Nothing more goes up until you press Upload.")}>Take back {going.length === 1 ? "the one that waits" : `the ${going.length} that wait`}</button> : null}
            <p className="min-w-56 flex-1 text-sm" style={going.length ? good : ink2}>
              {going.length ? `${many(going.length)} ${going.length === 1 ? "goes" : "go"} up without this PC. You can close this page.` : ready.length ? `To ${title}. After you press Upload, the PC can be off.` : editable.length ? "Open each video below to see what it needs." : "Everything on this list is on YouTube."}
              {dated.length ? ` ${dated.length === 1 ? `Public on ${sayTime(dated[0])}` : `Public from ${sayTime(dated[0])} to ${sayTime(dated.at(-1)!)}`}.` : ""}
            </p>
          </div>
          {say}
          <div className="grid gap-1 text-sm">
            {going.length && data.problem ? <p role="status" style={amber}>{data.problem}{data.until ? ` Next try: after ${sayTime(data.until)}.` : ""}</p> : null}
            {outside ? <p style={amber}>{many(outside)} {outside === 1 ? "is" : "are"} outside your posting hours, {hours.from} to {hours.to}. You can upload anyway.</p> : null}
            {last > 100 ? <p style={amber}>YouTube takes at most 100 uploads a day, and your channel may allow fewer. The rest goes up on the next days, soonest first.</p> : null}
          </div>
          <ul className="mt-4">{all.map((r) => (
            <VideoRow key={r.id} r={r} now={now} here sending={null} lists={lists.map((l) => l.title)} locked={busy || !!r.go}
              change={(patch) => put([{ ...r, ...patch }])}
              leave={(k: Part) => void ask(() => ({ action: "save", rows: [{ id: r.id, version: latest.current.data?.rows.find((x) => x.id === r.id)?.version ?? r.version, patch: { leave: [k] } }] }))}
              remove={() => void ask(() => ({ action: "remove", ids: [r.id] }))} />
          ))}</ul>
          <div className="mt-3 flex flex-wrap gap-4 text-sm" style={soft}>
            {going.length ? <button type="button" disabled={busy} className="underline underline-offset-2" onClick={() => void load()}>See how far it is</button> : null}
            {finished.length > 1 ? <button type="button" disabled={busy} className="underline underline-offset-2" onClick={() => void ask(() => ({ action: "remove", ids: finished.map((r) => r.id) }))}>Take the finished ones off this list</button> : null}
          </div>
        </section>
      ) : note.length ? say : null}
    </>
  );
}
