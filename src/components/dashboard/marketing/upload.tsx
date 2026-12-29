"use client";

import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { usePathname, useRouter } from "next/navigation";
import { ExternalLink, FilePlus2, Loader2 } from "lucide-react";
import { Card, Fold } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";
import { allRows, dropRows, fingerprint, keepRows, send, wait } from "@/lib/marketing/youtube/keep";
import { belongsTo, DAY_UNITS, failed, findOn, kindOf, missing, newRow, owed, readText, rowInstant, sayTime, subtitleLanguage, units, type OnChannel, type Row } from "@/lib/marketing/youtube/list";
import { Halt, onChannel, playlists, Refused, sendExtras, sendVideo, Stopped, whole, wrongSchedule, type Deps } from "@/lib/marketing/youtube/upload";
import { DriveList } from "./upload-drive";
import { amber, bad, Bulk, Choice, ink2, Labelled, many, mb, Out, post, QUEUE, studio, VideoRow, type Now } from "./upload-parts";

/* Connecting --------------------------------------------------------------------------------- */
const PROBLEMS: Record<string, string> = {
  cancelled: "Access wasn't given on Google's page, so nothing is connected.",
  client: "Google doesn't know this client ID and secret. Copy both again.",
  permission: "Google didn't give the YouTube permission. Connect again and leave its box ticked.",
  api: "Connected to Google, but YouTube Data API v3 isn't switched on yet. Do step 2, wait a minute, then connect again.",
  channel: "That Google account has no YouTube channel. Connect again and choose the channel's own account.",
  google: "Google didn't finish the connection. Try again.",
};

function Connect({ redirect, saved, problem }: { redirect: string; saved: boolean; problem?: string }) {
  const [id, setId] = useState("");
  const [secret, setSecret] = useState("");
  const [msg, setMsg] = useState(problem ? (PROBLEMS[problem] ?? PROBLEMS.google) : "");
  const [busy, setBusy] = useState(false);
  async function go(client?: { id: string; secret: string }) {
    setBusy(true);
    setMsg("");
    const r = await post({ action: "connect", ...(client ? { client } : {}) });
    if (r.ok && r.url) return window.location.assign(r.url);
    setBusy(false);
    setMsg(r.error ?? PROBLEMS.google);
  }
  return (
    <div className="grid gap-5">
      {msg ? <p role="alert" className="text-sm" style={bad}>{msg}</p> : null}
      {saved ? <div><button type="button" disabled={busy} className={btn} style={solid} onClick={() => void go()}>Connect a channel with Google</button></div> : null}
      <details open={!saved}>
        <summary className="cursor-pointer text-sm font-medium">{saved ? "Use another Google account" : "Set it up once"}</summary>
        <ol className="mt-3 grid list-decimal gap-2 pl-5 text-sm" style={ink2}>
          <li>In a browser signed in to the Google account that owns the channel, open <Out href="https://console.cloud.google.com/auth/overview/personal">Google&apos;s page for personal use</Out>. Choose <b>Web application</b> and add this redirect address:<code className="mt-1 block select-all break-all rounded-lg px-3 py-2 text-xs" style={{ background: "var(--d-card-2)", color: "#fff" }}>{redirect}</code>Read and accept Google&apos;s terms, press <b>Continue</b>, and keep the box with the client ID and secret open.</li>
          <li>In a new tab, open <Out href="https://console.cloud.google.com/apis/library/youtube.googleapis.com">YouTube Data API v3</Out>, check that the same project is chosen at the top, and press <b>Enable</b>. Do the same for <Out href="https://console.cloud.google.com/apis/library/drive.googleapis.com">Google Drive API</Out> and <Out href="https://console.cloud.google.com/apis/library/picker.googleapis.com">Google Picker API</Out>, so that uploads can also run with the PC off.</li>
          <li>Paste the two values here, connect, and choose the channel on Google&apos;s page.</li>
        </ol>
        <form className="mt-4 grid max-w-xl gap-4" autoComplete="off" onSubmit={(e) => { e.preventDefault(); void go({ id, secret }); }}>
          <Labelled name="Client ID">{(x) => <input id={x} value={id} onChange={(e) => setId(e.target.value)} className={field} style={fieldStyle} spellCheck={false} />}</Labelled>
          <Labelled name="Client secret" hint="Kept in this browser, encrypted. Each browser is connected by itself.">{(x) => <input id={x} type="password" autoComplete="off" value={secret} onChange={(e) => setSecret(e.target.value)} className={field} style={fieldStyle} />}</Labelled>
          <div><button disabled={busy || !id.trim() || !secret.trim()} className={btn} style={saved ? outline : solid}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null}Connect with Google</button></div>
        </form>
      </details>
    </div>
  );
}

/* The whole list ----------------------------------------------------------------------------- */
export type UploadProps = { channels: { id: string; title: string; held: string | null; /** On the server's list and not finished. */ waiting: number }[]; saved: boolean; redirect: string; problem?: string; chosen?: string; /** Back from choosing files in Google Drive. */ picked?: { added: number; again: number; other: number } | "problem"; hours: { from: string; to: string } };

const chosen = { border: "1px solid #fff", color: "#fff", background: "var(--d-card-2)" };
const never = () => () => {};
const openedAlone = (path: string) => {
  const nav = performance.getEntriesByType("navigation")[0];
  return !nav || new URL(nav.name).pathname.replace(/\/$/, "") === path;
};

export function Uploader(p: UploadProps) {
  // The page may talk to YouTube only when it was opened by itself: the browser sets that when it loads a page (next.config.ts).
  const path = usePathname();
  // Null while drawn on the server.
  const alone = useSyncExternalStore<boolean | null>(never, () => openedAlone(path), () => null);
  useEffect(() => { if (alone === false) window.location.reload(); }, [alone]);
  const router = useRouter();
  const [picked, setChannel] = useState(p.chosen ?? "");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [where, setWhere] = useState<"" | "pc" | "drive">(p.picked ? "drive" : "");
  const c = p.channels.find((x) => x.id === picked) ?? p.channels[0];
  if (!alone) return <p role="status" className="text-sm" style={soft}>Opening…</p>;
  if (!c) return <Card title="Connect your YouTube channel" hint="So that this page can upload to it. Only you can use the connection."><Connect redirect={p.redirect} saved={p.saved} problem={p.problem} /></Card>;
  const channel = c.id;
  const drive = (where || (c.waiting ? "drive" : "pc")) === "drive";
  const connecting = p.picked ? undefined : p.problem;
  return (
    <>
      <Card title="Channel">
        <div className="flex flex-wrap items-end gap-4">
          <div className="w-full max-w-xs"><Choice name="Upload to" value={channel} disabled={busy} options={p.channels.map((x) => [x.id, x.title])} onChange={setChannel} /></div>
          <button type="button" disabled={busy} className={btn} style={outline} onClick={async () => {
            if (!window.confirm(`Disconnect ${c.title} from this page? Videos already on YouTube stay as they are.${c.waiting ? ` ${many(c.waiting)} on the Google Drive list will not go up.` : ""}`)) return;
            const r = await post({ action: "disconnect", channel });
            setMsg(r.note ?? r.error ?? "");
            if (r.ok) router.refresh();
          }}>Disconnect</button>
        </div>
        {msg ? <p role="status" className="mt-3 text-sm" style={ink2}>{msg}</p> : null}
        <div className="mt-4"><Fold title="Connect another channel" open={!!connecting}><Connect redirect={p.redirect} saved={p.saved} problem={connecting} /></Fold></div>
      </Card>
      {c.held ? <p role="status" className="text-sm" style={amber}>{c.held}</p> : null}
      <div role="group" aria-label="Where the videos are" className="flex flex-wrap gap-3">
        <button type="button" disabled={busy} aria-pressed={!drive} className={btn} style={drive ? outline : chosen} onClick={() => setWhere("pc")}>On this PC</button>
        <button type="button" disabled={busy} aria-pressed={drive} className={btn} style={drive ? chosen : outline} onClick={() => setWhere("drive")}>In Google Drive, PC can be off</button>
      </div>
      {drive ? <DriveList key={`d${channel}`} channel={channel} title={c.title} held={!!c.held} hours={p.hours} picked={p.picked} problem={p.picked ? p.problem : undefined} />
        : <List key={channel} channel={channel} title={c.title} held={!!c.held} hours={p.hours} onBusy={setBusy} />}
    </>
  );
}

function List({ channel, title, held, hours, onBusy }: { channel: string; title: string; held: boolean; hours: UploadProps["hours"]; onBusy: (b: boolean) => void }) {
  const [rows, setRows] = useState<Row[] | null>(null);
  const [now, setNow] = useState(() => Date.now());
  const [note, setNote] = useState<{ ok: boolean; text: string }[]>([]);
  const [there, setThere] = useState<OnChannel[] | null>(null);
  const [lists, setLists] = useState<{ id: string; title: string }[]>([]);
  const [sending, setSending] = useState<Now>(null);
  const [running, setRunning] = useState(false);
  const [have, setHave] = useState<Set<string>>(new Set());
  const files = useRef(new Map<string, File>());
  const latest = useRef<Row[]>([]);
  const stop = useRef<AbortController | null>(null);
  const token = useRef<{ value: string; until: number } | null>(null);
  const picker = useRef<HTMLInputElement>(null);

  /** Every change is written down before the page shows it as done. */
  const put = useCallback(async (next: Row[]) => {
    latest.current = latest.current.map((r) => next.find((n) => n.key === r.key) ?? r).concat(next.filter((n) => !latest.current.some((r) => r.key === n.key)));
    setRows(latest.current);
    await keepRows(next);
  }, []);
  const change = useCallback((key: string, patch: Partial<Row>) => {
    const r = latest.current.find((x) => x.key === key);
    return r ? put([{ ...r, problem: undefined, ...patch }]) : Promise.resolve();
  }, [put]);

  const [deps] = useState<Deps>(() => ({
    net: send, wait, now: () => Date.now(),
    token: async (fresh) => {
      if (!fresh && token.current && token.current.until > Date.now()) return token.current.value;
      const r = await post({ action: "token", channel });
      if (!r.ok || !r.token) throw new Halt(r.error ?? "The connection to YouTube didn't answer.");
      // The marketing rules are asked again with each token, so a pause holds within minutes.
      token.current = { value: r.token, until: Date.now() + Math.min((r.seconds ?? 0) - 120, 300) * 1000 };
      return r.token;
    },
  }));
  const say = (ok: boolean, text: string) => setNote((n) => [...n, { ok, text }]);

  /** A short and a full-size video of one list may share a title: what this list put on the channel itself is no surprise. */
  const seenNow = useRef<OnChannel[] | null>(null);
  const match = useCallback((r: Row, seen = seenNow.current) => (seen ? findOn(r, seen.filter((v) => !latest.current.some((x) => x.videoId === v.id))) : r.found), []);
  /** Reads the channel, and marks what is on it already. */
  const look = useCallback(async () => {
    const seen = await onChannel(deps, channel);
    seenNow.current = seen;
    setThere(seen);
    const marked = latest.current.filter((r) => !r.videoId).map((r) => ({ ...r, found: match(r, seen) }));
    if (marked.length) await put(marked);
  }, [channel, deps, put, match]);

  useEffect(() => {
    let gone = false;
    void (async () => {
      const kept = await allRows().catch(() => null);
      if (gone) return;
      if (!kept) setNote([{ ok: false, text: "This browser doesn't let the page keep its list, so nothing can be uploaded safely. Don't use a private window." }]);
      latest.current = (kept ?? []).filter((r) => r.channel === channel);
      setRows(latest.current);
      if (held || !kept) return;
      try {
        await look();
        const l = await playlists(deps);
        if (!gone) setLists(l);
      } catch (e) {
        if (!gone) setNote([{ ok: false, text: e instanceof Error ? e.message : "The channel couldn't be read." }]);
      }
    })();
    const clock = setInterval(() => setNow(Date.now()), 30_000);
    return () => { gone = true; clearInterval(clock); stop.current?.abort(); };
  }, [channel, deps, held, look]);

  // Leaving while a video is on its way asks first. It could go on later, but the file would have to be added again.
  useEffect(() => {
    onBusy(running);
    if (!running) return;
    const leave = (e: BeforeUnloadEvent) => e.preventDefault();
    const click = (e: MouseEvent) => {
      const a = (e.target as Element).closest?.("a[href]");
      if (a && a.getAttribute("target") !== "_blank" && !window.confirm("A video is being uploaded. Leave this page?")) { e.preventDefault(); e.stopPropagation(); }
    };
    window.addEventListener("beforeunload", leave);
    document.addEventListener("click", click, true);
    return () => { window.removeEventListener("beforeunload", leave); document.removeEventListener("click", click, true); };
  }, [running, onBusy]);

  async function add(all: File[]) {
    setNote([]);
    const videos = all.filter((f) => kindOf(f.name) === "video");
    const next = new Map<string, Row>();
    let again = 0;
    for (const f of videos) {
      if (!f.size) { say(false, `${f.name} is empty.`); continue; }
      const print = await fingerprint(f);
      const key = `${channel}:${print}`;
      files.current.set(key, f);
      const old = next.get(key) ?? latest.current.find((r) => r.key === key);
      if (old) again++;
      else {
        const r = newRow(channel, print, { name: f.name, size: f.size });
        next.set(key, { ...r, found: match(r) });
      }
    }
    // Pictures, subtitles and texts go to the videos they are named after, also to those added earlier.
    const pool = new Map([...latest.current.filter((r) => !r.videoId && !r.upload).map((r) => [r.key, r] as const), ...next]);
    const names = [...pool.values()].map((r) => r.file.name);
    // The most exact name last, so that it wins.
    for (const f of all.filter((x) => !videos.includes(x)).sort((a, b) => a.name.length - b.name.length)) {
      const kind = kindOf(f.name);
      const mine = kind ? belongsTo(f.name, names) : [];
      if (!mine.length) { say(false, kind ? `No video goes with ${f.name}. Give it the video's name, or add it in the video's own details.` : `${f.name} isn't a video, picture, subtitles or text file.`); continue; }
      const read = kind === "text" ? readText(await f.text()) : null;
      if (read?.unread.length) say(false, `Not understood in ${f.name}: ${read.unread.join(", ")}.`);
      for (const [key, r] of pool) if (mine.includes(r.file.name)) {
        const more = kind === "picture" ? { picture: { name: f.name, blob: f } } : kind === "subtitles" ? { subtitles: { name: f.name, blob: f, lang: subtitleLanguage(f.name) } } : (read?.details ?? {});
        const r2 = { ...r, ...more };
        pool.set(key, { ...r2, found: match(r2) });
      }
    }
    await put([...pool.values()].sort((a, b) => a.file.name.localeCompare(b.file.name, undefined, { numeric: true })));
    setHave(new Set(files.current.keys()));
    if (next.size) say(true, `${many(next.size)} added.`);
    if (again) say(true, `${many(again)} ${again === 1 ? "was" : "were"} on the list already.`);
  }

  const all = rows ?? [];
  const open = all.filter((r) => !r.videoId);
  const editable = open.filter((r) => !r.upload);
  const ready = all.filter((r) => (r.videoId ? owed(r) : have.has(r.key) && !missing(r, now).length));
  const dated = ready.filter((r) => !r.videoId).flatMap((r) => rowInstant(r) ?? []).sort((a, b) => a - b);
  const outside = open.filter((r) => !r.hold && r.time && (r.time < hours.from || r.time > hours.to)).length;
  const clashes = (() => { const l = open.flatMap((r) => rowInstant(r) ?? []); return l.length - new Set(l).size; })();
  const waiting = (there ?? []).filter((v) => v.publishAt && v.publishAt > now).sort((a, b) => a.publishAt! - b.publishAt!);
  const need = units(ready);

  /** The server may send this file again: it is done here, or was never sent. */
  const release = (r: Row) => void post({ action: "release", channel, size: r.file.size }, QUEUE);

  async function go() {
    setNote([]);
    setRunning(true);
    const cut = new AbortController();
    stop.current = cut;
    let sent = 0, tried = 0;
    const finished = await navigator.locks.request("wa-youtube-upload", { ifAvailable: true }, async (lock) => {
      if (!lock) return "Another tab is uploading. Use that one, or close it first.";
      try {
        // Another tab may have moved on since this one was opened.
        latest.current = (await allRows()).filter((r) => r.channel === channel);
        setRows(latest.current);
        token.current = null;
        await look();
        // Soonest first, so that a daily limit holds back the ones with the most time left.
        const queue = latest.current.filter((r) => (r.videoId ? owed(r) : files.current.has(r.key) && !missing(r, Date.now()).length)).sort((a, b) => (rowInstant(a) ?? Infinity) - (rowInstant(b) ?? Infinity)).map((r) => r.key);
        for (const key of queue) {
          let r = latest.current.find((x) => x.key === key)!;
          tried++;
          setSending({ key, sent: 0 });
          try {
            if (!r.videoId) {
              await deps.token();
              // The server's Google Drive list may hold the same file: only one of the two may send it.
              const mine = await post({ action: "claim", channel, size: r.file.size }, QUEUE);
              if (!mine.ok) throw mine.status === 409 ? new Refused(mine.error!) : new Halt(mine.error ?? "The list couldn't be checked.");
              const v = await sendVideo(deps, r, whole(files.current.get(key)!), {
                save: (upload) => change(key, { upload }),
                recheck: async () => { await look(); if (latest.current.find((x) => x.key === key)?.found?.same === "file") throw new Refused("This file is already on the channel."); },
                progress: (n) => setSending({ key, sent: n }),
              }, cut.signal);
              await change(key, { videoId: v.id, upload: undefined, found: undefined, problem: wrongSchedule(r, v) ?? undefined });
              sent++;
              release(r);
              r = latest.current.find((x) => x.key === key)!;
            }
            if (owed(r)) await sendExtras(deps, { ...r, videoId: r.videoId! }, lists, (s) => change(key, { sent: s, problem: r.problem }), cut.signal);
          } catch (e) {
            if (!(e instanceof Refused)) throw e;
            await change(key, { problem: e.message });
          }
        }
        await look().catch(() => undefined);
        return null;
      } catch (e) {
        return e instanceof Stopped ? "Stopped. Press Upload to go on from there." : e instanceof Halt ? e.message : "Something went wrong on this page. Reload it, add the files again and press Upload: nothing goes up twice.";
      }
    });
    setSending(null);
    setRunning(false);
    setNow(Date.now());
    const left = latest.current.filter((r) => (r.videoId ? owed(r) : true)).length;
    setNote([
      ...(sent ? [{ ok: true, text: `${many(sent)} uploaded.` }] : []),
      ...(finished ? [{ ok: false, text: finished }] : tried ? [] : [{ ok: false, text: "Nothing is ready to upload." }]),
      ...(left ? [{ ok: !finished, text: `${many(left)} still ${left === 1 ? "waits" : "wait"} on this list.` }] : []),
    ]);
  }

  if (!rows) return <p role="status" className="text-sm" style={soft}>Reading the list…</p>;
  const doneRows = all.filter((r) => r.videoId && !owed(r) && !r.problem && !failed(r).length);
  return (
    <>
      <Card title="Videos" hint="Add the videos, and with them their thumbnails (.jpg, .png), subtitles (.srt) and descriptions (.txt). Each goes to the video it is named after.">
        <div onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); if (!running) void add([...e.dataTransfer.files]); }} className="flex flex-wrap items-center gap-4 rounded-2xl border border-dashed p-5" style={{ borderColor: "var(--d-line)" }}>
          <input ref={picker} type="file" multiple className="sr-only" tabIndex={-1} aria-label="Videos and their files" onChange={(e) => { const l = [...(e.target.files ?? [])]; e.target.value = ""; if (l.length) void add(l); }} />
          <button type="button" disabled={running} className={btn} style={all.length ? outline : solid} onClick={() => picker.current?.click()}><FilePlus2 className="size-4" aria-hidden />Add files</button>
          <span className="text-sm" style={soft}>or drop them here</span>
        </div>
        {editable.length ? <Bulk rows={editable} taken={[...waiting.map((v) => v.publishAt!), ...open.filter((r) => r.upload).flatMap((r) => rowInstant(r) ?? [])]} lists={lists} locked={running} now={deps.now} put={(l) => put(l.map((r) => ({ ...r, found: match(r) })))} say={setNote} /> : null}
      </Card>
      {all.length ? (
        <section className="dash-card px-5 py-5 sm:px-6" aria-label="List of videos">
          <div className="flex flex-wrap items-center gap-3">
            {running ? <button type="button" className={btn} style={outline} onClick={() => stop.current?.abort()}><Loader2 className="size-4 animate-spin" aria-hidden />Stop</button>
              : <button type="button" disabled={held || !ready.length} className={btn} style={solid} onClick={() => void go()}>{!ready.length ? "Upload" : ready.every((r) => r.videoId) ? "Add the missing parts" : `Upload ${many(ready.length)}`}</button>}
            <p className="min-w-56 flex-1 text-sm" style={ink2}>
              {running ? "Keep this page open until the uploads are done. After that YouTube publishes them, even when the PC is off."
                : dated.length ? `To ${title}. They go public by themselves${dated.length > 1 ? `, from ${sayTime(dated[0])} to ${sayTime(dated.at(-1)!)}` : ` on ${sayTime(dated[0])}`}.` : ready.length ? `To ${title}.` : open.some((r) => !missing(r, now).length) ? "Add the files again to go on. Nothing goes up twice." : open.length ? "Open each video below to see what it needs." : "Everything on this list is on YouTube."}
            </p>
          </div>
          <div className="mt-3 grid gap-1 text-sm">
            {note.map((n, i) => <p key={i} role={n.ok ? "status" : "alert"} style={n.ok ? ink2 : bad}>{n.text}</p>)}
            {!running && outside ? <p style={amber}>{many(outside)} {outside === 1 ? "is" : "are"} outside your posting hours, {hours.from} to {hours.to}. You can upload anyway.</p> : null}
            {!running && clashes ? <p style={amber}>Two or more have the same date and time.</p> : null}
            {!running && (need > DAY_UNITS || ready.length > 100) ? <p style={amber}>This is more than YouTube&apos;s free allowance for one day. The page stops when it is used up; press Upload again the next day for the rest.</p> : null}
          </div>
          <ul className="mt-4">{all.map((r) => <VideoRow key={r.key} r={r} now={now} here={have.has(r.key)} sending={sending} lists={lists.map((l) => l.title)} locked={running} leave={(k) => void change(r.key, { problem: r.problem, [k]: k === "playlist" ? "" : undefined, sent: { ...r.sent, [k]: undefined } })} change={(patch) => void change(r.key, { problem: r.videoId ? r.problem : undefined, ...patch, ...(patch.title === undefined ? {} : { found: match({ ...r, ...patch }) }) })} remove={() => { latest.current = latest.current.filter((x) => x.key !== r.key); setRows(latest.current); void dropRows([r.key]); if (!r.videoId) release(r); }} />)}</ul>
          {doneRows.length > 1 && !running ? <button type="button" className="mt-3 text-sm underline underline-offset-2" style={soft} onClick={() => { const keys = doneRows.map((r) => r.key); latest.current = latest.current.filter((r) => !keys.includes(r.key)); setRows(latest.current); void dropRows(keys); }}>Take the finished ones off this list</button> : null}
          <p className="mt-3 text-xs" style={soft}>{mb(all.reduce((s, r) => s + r.file.size, 0))} in all. The list is kept in this browser.</p>
        </section>
      ) : note.length ? <div className="grid gap-1 text-sm">{note.map((n, i) => <p key={i} role={n.ok ? "status" : "alert"} style={n.ok ? ink2 : bad}>{n.text}</p>)}</div> : null}
      {there ? (
        <section className="dash-card px-5 sm:px-6" aria-label="Already scheduled">
          <Fold title="Already scheduled on this channel" value={waiting.length || "None"}>
            <ul className="grid grid-cols-1 gap-2 text-sm">{waiting.map((v) => <li key={v.id} className="flex justify-between gap-4"><a href={studio(v.id)} target="_blank" rel="noreferrer" className="min-w-0 truncate hover:underline">{v.title}<ExternalLink className="ml-1 inline size-3" aria-hidden /></a><span className="shrink-0" style={soft}>{sayTime(v.publishAt!)}</span></li>)}</ul>
          </Fold>
        </section>
      ) : null}
    </>
  );
}
