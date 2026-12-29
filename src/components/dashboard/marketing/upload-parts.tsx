"use client";

import { useId, useState, type ReactNode } from "react";
import { Fold } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline, soft } from "@/components/dashboard/plans/client";
import { CATEGORIES, failed, inIndia, missing, owed, readTable, readTime, rowInstant, sameFile, sayTime, spread, subtitleLanguage, type Answer, type Row } from "@/lib/marketing/youtube/list";

/** What the two lists on the upload page share: the one kept in this browser and the timetable of the linked folder. */
export const bad = { color: "#ff9a8a" };
export const good = { color: "#7ddc9a" };
export const amber = { color: "#ffd479" };
export const ink2 = { color: "var(--d-ink-2)" };
const API = "/api/dashboard/marketing/youtube";
/** The timetable of the linked folder, and which of the two lists may send a file. */
export const QUEUE = `${API}/queue`;
export const studio = (id: string) => `https://studio.youtube.com/video/${id}/edit`;
export const Out = ({ href, children }: { href: string; children: ReactNode }) => <a href={href} target="_blank" rel="noreferrer" className="underline underline-offset-2">{children}</a>;
export const mb = (n: number) => (n >= 1e9 ? `${(n / 1e9).toFixed(1)} GB` : `${Math.max(1, Math.round(n / 1e6))} MB`);
export const many = (n: number, one = "video") => `${n} ${one}${n === 1 ? "" : "s"}`;

export async function post(body: object, to = API): Promise<{ ok: boolean; error?: string; note?: string; url?: string; token?: string; seconds?: number; status?: number }> {
  try {
    const res = await fetch(to, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    return { ok: false, error: res.status === 401 ? "You were signed out. Sign in again in another tab, then press Upload." : "That didn't work. Try again.", ...(await res.json().catch(() => ({}))), status: res.status };
  } catch {
    return { ok: false, error: "Network error. Try again." };
  }
}

export function Labelled({ name, hint, children }: { name: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{name}</label>
      {children(id)}
      {hint ? <p className="mt-1.5 text-xs" style={soft}>{hint}</p> : null}
    </div>
  );
}
export const Choice = ({ name, value, onChange, options, first, disabled }: { name: string; value: string; onChange: (v: string) => void; options: [string, string][]; first?: string; disabled?: boolean }) => (
  <Labelled name={name}>
    {(id) => (
      <select id={id} value={value} disabled={disabled} onChange={(e) => onChange(e.target.value)} className={field} style={fieldStyle}>
        {first !== undefined ? <option value="">{first}</option> : null}
        {options.map(([k, v]) => <option key={k} value={k}>{v}</option>)}
      </select>
    )}
  </Labelled>
);

/* One video ---------------------------------------------------------------------------------- */
export type Now = { key: string; sent: number } | null;
export type Part = "picture" | "subtitles" | "playlist";
const PART = { picture: "Thumbnail", subtitles: "Subtitles", playlist: "Playlist" };

function State({ r, now, here, sending }: { r: Row; now: number; here: boolean; sending: Now }) {
  if (sending?.key === r.key) return <span style={ink2}>{r.videoId ? "Adding the extras" : `Uploading, ${Math.floor((sending.sent / Math.max(1, r.file.size)) * 100)}%`}</span>;
  const at = rowInstant(r);
  if (r.videoId) return r.problem || failed(r).length ? <span style={amber}>On YouTube, check it</span> : owed(r) ? <span style={amber}>On YouTube, extras to add</span> : <span style={good}>{r.hold ? "On YouTube, private" : at && at < now ? "Published" : "Scheduled"}</span>;
  if (r.problem) return <span style={bad}>Not uploaded</span>;
  const n = missing(r, now).length;
  if (n) return <span style={amber}>{n === 1 ? "1 thing to add" : `${n} things to add`}</span>;
  if (!here) return <span style={amber}>{r.upload ? "Stopped halfway. Add the file again" : "Add the file again"}</span>;
  return <span style={ink2}>{r.upload ? "Stopped halfway" : "Ready"}</span>;
}

/** A video's details, as they can be changed. `attach` is where its picture and subtitles come from, which differs between the lists. */
export function Fields({ r, fixed, lists, change, playlistFixed, holdable = true, timeHint, attach }: { r: Row; fixed: boolean; lists: string[]; change: (p: Partial<Row>) => void; playlistFixed: boolean; holdable?: boolean; timeHint?: string; attach: ReactNode }) {
  const text = (name: string, k: "title" | "tags", hint?: string) => <Labelled name={name} hint={hint}>{(id) => <input id={id} value={r[k]} disabled={fixed} onChange={(e) => change({ [k]: e.target.value })} className={field} style={fieldStyle} />}</Labelled>;
  return (
    <>
      {text("Title", "title", `${r.title.trim().length} of 100`)}
      <Labelled name="Description">{(id) => <textarea id={id} rows={6} value={r.description} disabled={fixed} onChange={(e) => change({ description: e.target.value })} className={field} style={fieldStyle} />}</Labelled>
      <div className="grid gap-4 sm:grid-cols-3">
        <Labelled name="Date" hint={timeHint}>{(id) => <input id={id} type="date" value={r.day} disabled={fixed || r.hold} onChange={(e) => change({ day: e.target.value })} className={field} style={{ ...fieldStyle, colorScheme: "dark" }} />}</Labelled>
        <Labelled name="Time (IST)">{(id) => <input id={id} type="time" value={r.time} disabled={fixed || r.hold} onChange={(e) => change({ time: e.target.value })} className={field} style={{ ...fieldStyle, colorScheme: "dark" }} />}</Labelled>
        {holdable ? <label className="flex items-center gap-2.5 text-sm sm:pt-7"><input type="checkbox" checked={r.hold} disabled={fixed} onChange={(e) => change({ hold: e.target.checked })} className="size-4" />Keep it private, no date</label> : null}
      </div>
      <div className="grid gap-4 sm:grid-cols-3">
        <Choice name="Made for kids?" value={r.kids} first="Choose" disabled={fixed} options={YES_NO} onChange={(v) => change({ kids: v as Answer })} />
        <Choice name="Realistic AI content?" value={r.ai} first="Choose" disabled={fixed} options={YES_NO} onChange={(v) => change({ ai: v as Answer })} />
        <Choice name="Playlist" value={r.playlist} first="None" disabled={playlistFixed} options={[...new Set([...lists, ...(r.playlist ? [r.playlist] : [])])].map((l) => [l, l])} onChange={(v) => change({ playlist: v })} />
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {text("Tags", "tags", "Separate them with commas.")}
        <Choice name="Category" value={r.category} disabled={fixed} options={Object.entries(CATEGORIES)} onChange={(v) => change({ category: v })} />
        {attach}
      </div>
    </>
  );
}
export const YES_NO: [string, string][] = [["yes", "Yes"], ["no", "No"]];
export const LANGS: [string, string][] = [["en", "English"], ["hi", "Hindi"]];
/** A title already used on the channel: the same video, or another one on purpose. */
export const Again = ({ found, value, disabled, onChange }: { found: NonNullable<Row["found"]>; value: boolean; disabled: boolean; onChange: (v: boolean) => void }) => (
  <div className="grid gap-2 text-sm">
    <p style={ink2}><Out href={studio(found.id)}>See the one on the channel</Out></p>
    {found.same === "title" ? <label className="flex items-start gap-2.5"><input type="checkbox" checked={value} disabled={disabled} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4" />This is another video. Upload it too</label> : null}
  </div>
);

export function VideoRow({ r, now, here, sending, lists, locked, change, leave, remove }: { r: Row; now: number; here: boolean; sending: Now; lists: string[]; locked: boolean; change: (p: Partial<Row>) => void; leave: (k: Part) => void; remove: () => void }) {
  const at = rowInstant(r);
  const why = r.videoId ? [] : missing(r, now);
  // Once an upload has begun, YouTube already has these words.
  const fixed = locked || !!r.videoId || !!r.upload;
  const attach = (name: string, k: "picture" | "subtitles", accept: string) => (
    <Labelled name={name} hint={r[k] ? r[k]!.name : undefined}>
      {(id) => <input id={id} type="file" accept={accept} disabled={locked || r.sent?.[k] === true} className="block w-full text-xs" onChange={(e) => {
        const f = e.target.files?.[0];
        if (f) change(k === "picture" ? { picture: { name: f.name, blob: f } } : { subtitles: { name: f.name, blob: f, lang: subtitleLanguage(f.name) } });
        e.target.value = "";
      }} />}
    </Labelled>
  );
  return (
    <li className="border-t" style={{ borderColor: "var(--d-line)" }}>
      <details className="fold">
        <summary className="text-sm">
          <span className="min-w-0 flex-1">
            <span className="block truncate font-medium" style={{ color: "#fff" }}>{r.title || r.file.name}</span>
            <span className="block truncate text-xs" style={soft}>{r.hold ? "Stays private" : at ? sayTime(at) : "No date yet"} · {r.file.name}</span>
          </span>
          <span className="max-w-[45%] shrink-0 text-right text-xs"><State r={r} now={now} here={here} sending={sending} /></span>
        </summary>
        <div className="grid grid-cols-1 gap-4 pb-5 pt-2">
          {r.problem ? <p role="alert" className="text-sm" style={bad}>{r.problem}</p> : null}
          {(["picture", "subtitles", "playlist"] as const).filter((k) => typeof r.sent?.[k] === "string").map((k) => (
            <p key={k} className="text-sm" style={amber}>
              {PART[k]}: {r.sent![k]}.{" "}
              <button type="button" disabled={locked} className="underline underline-offset-2" onClick={() => leave(k)}>Leave it out</button>
            </p>
          ))}
          {why.length ? <ul className="grid gap-1 text-sm" style={amber}>{why.map((w) => <li key={w}>{w}.</li>)}</ul> : null}
          {r.found && !r.videoId ? <Again found={r.found} value={r.again} disabled={fixed} onChange={(again) => change({ again })} /> : null}
          <Fields r={r} fixed={fixed} lists={lists} change={change} playlistFixed={locked || r.sent?.playlist === true} attach={<>
            {attach("Thumbnail", "picture", "image/jpeg,image/png")}
            {attach("Subtitles", "subtitles", ".srt,.vtt,.sbv")}
            {r.subtitles ? <Choice name="Subtitles are in" value={r.subtitles.lang} disabled={locked || r.sent?.subtitles === true} options={LANGS} onChange={(lang) => change({ subtitles: { ...r.subtitles!, lang } })} /> : null}
          </>} />
          <div className="flex flex-wrap items-center gap-4 text-sm">
            {r.videoId ? <Out href={studio(r.videoId)}>Open in YouTube Studio</Out> : null}
            <button type="button" disabled={locked} onClick={remove} className="underline underline-offset-2 disabled:opacity-50" style={soft}>{r.videoId ? "Take off this list (it stays on YouTube)" : "Remove from the list"}</button>
          </div>
          {r.upload && !r.videoId ? <p className="text-xs" style={soft}>Its upload has begun, so its details are fixed. To change them, remove it and add the file again.</p> : null}
        </div>
      </details>
    </li>
  );
}


/* For the whole list ------------------------------------------------------------------------- */
/** Dates, the same answer for all, and details from a sheet. `rows` are those that can still change. */
export function Bulk({ rows, taken, lists, locked, now, put, say }: { rows: Row[]; taken: number[]; lists: { id: string; title: string }[]; locked: boolean; now: () => number; put: (rows: Row[]) => void | Promise<void>; say: (notes: { ok: boolean; text: string }[]) => void }) {
  const [day, setDay] = useState(() => inIndia(Date.now() + 86_400_000).day);
  const [times, setTimes] = useState("11:00, 18:00");
  const [every, setEvery] = useState("1");
  const [table, setTable] = useState("");

  async function dates() {
    const list = rows.filter((r) => !r.hold);
    const clocks = times.split(",").filter((t) => t.trim()).map(readTime);
    const slots = clocks.every((t) => t !== null) ? spread(list.length, day, clocks, Number(every), now(), new Set(taken)) : [];
    if (slots.length < list.length) return say([{ ok: false, text: "Write the times like 11:00, 18:00, and choose a first day." }]);
    await put(list.map((r, i) => ({ ...r, ...slots[i], problem: undefined })));
    say([{ ok: true, text: list.length ? `${many(list.length)} dated, up to ${sayTime(rowInstant({ ...slots.at(-1)!, hold: false })!)}. Check them below.` : "There is nothing to date." }]);
  }
  async function fill() {
    const t = readTable(table);
    if (!t.ok) return say([{ ok: false, text: t.error }]);
    const changed: Row[] = [];
    const lost: string[] = [];
    for (const { file, details } of t.rows) {
      const hits = rows.filter((r) => sameFile(r.file.name, file));
      if (!hits.length) lost.push(file);
      for (const r of hits) changed.push({ ...r, ...details, problem: undefined });
    }
    if (changed.length) { await put(changed); setTable(""); }
    say([
      ...(changed.length ? [{ ok: true, text: `${many(changed.length)} filled in.` }] : []),
      ...(t.unread.length ? [{ ok: false, text: `Not understood: ${t.unread.join(", ")}.` }] : []),
      ...(lost.length ? [{ ok: false, text: `Not on this list, so not used: ${lost.join(", ")}.` }] : []),
    ]);
  }
  const forAll = (patch: Partial<Row>) => void put(rows.map((r) => ({ ...r, ...patch })));
  return (
    <div className="mt-5">
      <Fold title="Dates for the whole list" value="Spread them over days" open>
        <div className="grid items-end gap-4 sm:grid-cols-4">
          <Labelled name="First day">{(id) => <input id={id} type="date" value={day} onChange={(e) => setDay(e.target.value)} className={field} style={{ ...fieldStyle, colorScheme: "dark" }} />}</Labelled>
          <Labelled name="Times each day (IST)">{(id) => <input id={id} value={times} onChange={(e) => setTimes(e.target.value)} className={field} style={fieldStyle} />}</Labelled>
          <Choice name="Every" value={every} options={[["1", "day"], ["2", "2 days"], ["3", "3 days"], ["7", "week"]]} onChange={setEvery} />
          <button type="button" disabled={locked} className={`${btn} justify-self-start`} style={outline} onClick={() => void dates()}>Set the dates</button>
        </div>
      </Fold>
      <Fold title="The same for all" value="Kids, AI, playlist, category" open>
        <div className="grid gap-4 sm:grid-cols-4">
          {([["Made for kids?", "kids", [["yes", "Yes"], ["no", "No"]]], ["Realistic AI content?", "ai", [["yes", "Yes"], ["no", "No"]]], ["Playlist", "playlist", lists.map((l) => [l.title, l.title])], ["Category", "category", Object.entries(CATEGORIES)]] as [string, "kids" | "ai" | "playlist" | "category", [string, string][]][]).map(([name, k, options]) => (
            <Choice key={k} name={name} disabled={locked} first={k === "playlist" ? "None" : "Choose for all"} options={options} value={rows.every((r) => r[k] === rows[0][k]) ? rows[0][k] : ""} onChange={(v) => { if (v || k === "playlist") forAll({ [k]: v }); }} />
          ))}
        </div>
        <p className="mt-2 text-xs" style={soft}>Made for kids and AI content are your statements to YouTube, so nothing goes up until you have chosen.</p>
      </Fold>
      <Fold title="Paste details from a sheet" value="For many videos">
        <p className="mb-2 text-xs" style={soft}>Copy the cells with their first row. Columns: File, Title, Description, Tags, Playlist, Date, Time, Made for kids, AI. Only File is needed.</p>
        <textarea aria-label="Cells from a sheet" rows={5} value={table} onChange={(e) => setTable(e.target.value)} className={field} style={fieldStyle} />
        <button type="button" disabled={locked || !table.trim()} className={`${btn} mt-3`} style={outline} onClick={() => void fill()}>Fill in the videos</button>
      </Fold>
    </div>
  );
}
