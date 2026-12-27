"use client";

import { useId, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";
import { activity as activityShape, APPS, controls as controlsShape, KINDS, MODES, PLACES, PLATFORMS, STATUSES, UNLIMITED, type Activity, type AppId, type Change, type Controls, type Kind, type Platform } from "@/lib/marketing/schema";
import type { StoredAccount, StoredActivity } from "@/lib/marketing/store";

type Reply = { ok?: boolean; error?: string; note?: string };
const ink2 = { color: "var(--d-ink-2)" };
const bad = { color: "#ff9a8a" };
const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const WEEK = [1, 2, 3, 4, 5, 6, 0];

function useAction() {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(body: Change, done: string): Promise<boolean> {
    setWorking(true);
    setMsg(null);
    try {
      const res = await fetch("/api/dashboard/marketing", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const r = (await res.json().catch(() => ({}))) as Reply;
      setMsg(r.ok ? { ok: true, text: r.note ?? done } : { ok: false, text: r.error ?? "That didn't work. Try again." });
      // A failed reading still stores what it could and why, so the page is drawn again either way.
      if (r.ok || body.action === "collect") startRefresh(() => router.refresh());
      return !!r.ok;
    } catch {
      setMsg({ ok: false, text: "Network error. Try again." });
      return false;
    } finally {
      setWorking(false);
    }
  }
  const busy = working || refreshing;
  const note = (
    <span role={msg && !msg.ok ? "alert" : "status"} className="text-sm" style={msg && !msg.ok ? bad : ink2}>
      {busy ? <Loader2 className="inline size-4 animate-spin" aria-label="Working" /> : msg?.text}
    </span>
  );
  return { busy, run, note, setMsg };
}

function Field({ name, hint, children }: { name: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className="mb-1.5 block text-sm font-medium">{name}</label>
      {children(id)}
      {hint ? <p className="mt-1.5 text-xs" style={soft}>{hint}</p> : null}
    </div>
  );
}

function Pick<T extends string>({ name, hint, value, options, onChange }: { name: string; hint?: string; value: T; options: Partial<Record<T, string>>; onChange: (v: T) => void }) {
  return (
    <Field name={name} hint={hint}>
      {(id) => (
        <select id={id} value={value} onChange={(e) => onChange(e.target.value as T)} className={field} style={fieldStyle}>
          {(Object.entries(options) as [T, string][]).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
      )}
    </Field>
  );
}

export function PauseAll({ paused, version }: { paused: boolean; version: number }) {
  const a = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={a.busy} className={btn} style={paused ? solid : outline} onClick={() => a.run({ action: "pause", paused: !paused, version }, paused ? "Marketing is on again." : "Everything is paused.")}>
        {paused ? "Resume marketing" : "Pause all marketing"}
      </button>
      {a.note}
    </div>
  );
}

/** Holds or frees one channel without opening its page. */
export function PauseChannel({ stored }: { stored: StoredAccount }) {
  const a = useAction();
  if (!stored.url || !stored.version) return null;
  const on = stored.mode === "on";
  const name = PLATFORMS[stored.platform];
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={a.busy} className={btn} style={on ? outline : solid} onClick={() => a.run({ action: "mode", app: stored.app, platform: stored.platform, mode: on ? "paused" : "on", version: stored.version }, on ? `${name} is paused.` : `${name} is on.`)}>
        {on ? `Pause ${name}` : `Turn ${name} on`}
      </button>
      {a.note}
    </div>
  );
}

export function ReadNow() {
  const a = useAction();
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" disabled={a.busy} className={btn} style={outline} onClick={() => a.run({ action: "collect" }, "Read.")}>Read the numbers now</button>
      {a.note}
    </div>
  );
}

const Check = ({ checked, onChange, children }: { checked: boolean; onChange: (v: boolean) => void; children: ReactNode }) => (
  <label className="flex items-start gap-2.5 text-sm">
    <input type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} className="mt-0.5 size-4 shrink-0" />
    <span>{children}</span>
  </label>
);

/* A saved form is drawn afresh from what was stored. Its message lives one level up, so "Saved." outlasts that. */
type Act = ReturnType<typeof useAction>;
export function ControlsForm({ stored }: { stored: Controls & { version: number } }) {
  const action = useAction();
  return <ControlsFields key={stored.version} stored={stored} action={action} />;
}
export function AccountForm({ stored }: { stored: StoredAccount }) {
  const action = useAction();
  return <AccountFields key={stored.version} stored={stored} action={action} />;
}

function ControlsFields({ stored, action: a }: { stored: Controls & { version: number }; action: Act }) {
  const { version, ...rules } = stored;
  const [v, setV] = useState<Controls>(rules);
  async function save() {
    const ok = controlsShape.safeParse(v);
    if (!ok.success) return a.setMsg({ ok: false, text: ok.error.issues[0].message });
    await a.run({ action: "controls", controls: ok.data, version }, "Saved.");
  }
  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <Check checked={v.approval} onChange={(approval) => setV({ ...v, approval })}>
        Every post and comment needs my approval first
        <span className="mt-0.5 block text-xs" style={soft}>If the wording changes afterwards, it needs a new approval.</span>
      </Check>
      <div className="grid gap-4 sm:grid-cols-2">
        <Field name="Earliest time">{(id) => <input id={id} type="time" required value={v.from} onChange={(e) => setV({ ...v, from: e.target.value })} className={field} style={fieldStyle} />}</Field>
        <Field name="Latest time">{(id) => <input id={id} type="time" required value={v.to} onChange={(e) => setV({ ...v, to: e.target.value })} className={field} style={fieldStyle} />}</Field>
      </div>
      <fieldset>
        <legend className="mb-1.5 text-sm font-medium">Posting days</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-2">
          {WEEK.map((d) => <Check key={d} checked={v.days.includes(d)} onChange={(on) => setV({ ...v, days: on ? [...v.days, d].sort() : v.days.filter((x) => x !== d) })}>{DAYS[d]}</Check>)}
        </div>
      </fieldset>
      <Check checked={v.collect} onChange={(collect) => setV({ ...v, collect })}>
        Read the channels&apos; numbers automatically
        <span className="mt-0.5 block text-xs" style={soft}>Every four hours. Free, and only counts: never who watched or liked.</span>
      </Check>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={a.busy} className={btn} style={solid}>Save controls</button>
        {a.note}
      </div>
    </form>
  );
}

function AccountFields({ stored, action: a }: { stored: StoredAccount; action: Act }) {
  const { app, platform, version } = stored;
  const [link, setLink] = useState(stored.url);
  const [mode, setMode] = useState(stored.mode);
  const [n, setN] = useState({ perDay: String(stored.perDay), perWeek: String(stored.perWeek), goal: String(stored.goal || "") });
  const [note, setNote] = useState(stored.note);
  const [bank, setBank] = useState(stored.bank ?? "");
  const number = (name: string, k: keyof typeof n, min: number, max: number, hint?: string) => (
    <Field name={name} hint={hint}>{(id) => <input id={id} type="number" min={min} max={max} value={n[k]} onChange={(e) => setN({ ...n, [k]: e.target.value })} className={field} style={fieldStyle} />}</Field>
  );
  return (
    <form
      className="grid gap-4"
      onSubmit={(e) => {
        e.preventDefault();
        void a.run({ action: "account", app, platform, version, account: { link, mode, perDay: Number(n.perDay), perWeek: Number(n.perWeek), goal: Number(n.goal || 0), note, bank } }, "Saved.");
      }}
    >
      <Field name={platform === "youtube" ? "Channel link" : "Profile link"} hint={platform === "youtube" ? "The link, or the name starting with @." : "The link, or the name."}>
        {(id) => <input id={id} value={link} spellCheck={false} onChange={(e) => setLink(e.target.value)} className={field} style={fieldStyle} />}
      </Field>
      <Pick name="Marketing here is" value={mode} options={MODES} onChange={setMode} hint="Paused and Off both hold every post. Numbers are still read. The channel shows on wonderapps.biz unless it is Off." />
      <Check checked={Boolean(bank)} onChange={(on) => setBank(on ? stored.bank || new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Kolkata" }) : "")}>
        Build a bank of videos first
        <span className="mt-0.5 block text-xs" style={soft}>Approved videos go out as soon as they are ready: dates, hours and limits don&apos;t hold them, a pause does. Untick it to go back to the schedule, then move the dates.</span>
      </Check>
      <div className="grid gap-4 sm:grid-cols-3">
        {number("Most per day", "perDay", 1, 20)}
        {number("Most per week", "perWeek", 1, 100)}
        {number(platform === "youtube" ? "Subscriber goal" : "Follower goal", "goal", 0, 100_000_000)}
      </div>
      <p className="text-xs" style={soft}>The limits count marketing posts and comments. Course videos and changes to the channel itself don&apos;t count.</p>
      <Field name="Note">{(id) => <textarea id={id} rows={2} maxLength={1000} value={note} onChange={(e) => setNote(e.target.value)} className={field} style={fieldStyle} />}</Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={a.busy} className={btn} style={solid}>Save channel</button>
        {a.note}
      </div>
    </form>
  );
}

export function KeyForm({ app, platform, keyed }: { app: AppId; platform: Platform; keyed: boolean }) {
  const a = useAction();
  const [key, setKey] = useState("");
  return (
    <form
      className="grid gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await a.run({ action: "key", app, platform, key: key.trim() }, "Accepted and saved. Press “Read the numbers now”.")) setKey("");
      }}
    >
      <Field name={keyed ? "New key" : "Key"} hint={`Checked with ${PLATFORMS[platform]} before it is saved. Stored encrypted and never shown again.`}>
        {(id) => <input id={id} type="password" autoComplete="off" spellCheck={false} value={key} onChange={(e) => setKey(e.target.value)} className={`${field} font-mono`} style={fieldStyle} />}
      </Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={a.busy || !key.trim()} className={btn} style={outline}>{keyed ? "Replace key" : "Save key"}</button>
        {a.note}
      </div>
    </form>
  );
}

function ActivityForm({ stored, start, onDone, action: a }: { stored?: StoredActivity; start: Activity; onDone: () => void; action: Act }) {
  const [v, setV] = useState<Activity>(start);
  const set = <K extends keyof Activity>(k: K) => (x: Activity[K]) => setV({ ...v, [k]: x });
  const input = (name: string, k: "title" | "where" | "day" | "time" | "link", type = "text", hint?: string) => (
    <Field name={name} hint={hint}>{(id) => <input id={id} type={type} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={field} style={fieldStyle} />}</Field>
  );
  const { approved, ...rest } = STATUSES;
  async function save() {
    const ok = activityShape.safeParse(v);
    if (!ok.success) return a.setMsg({ ok: false, text: ok.error.issues[0].message });
    if (await a.run({ action: "activity", id: stored?.id ?? null, activity: ok.data, version: stored?.version ?? 0 }, "Saved.")) onDone();
  }
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      {input("What", "title")}
      <div className="grid gap-4 sm:grid-cols-3">
        <Pick name="App" value={v.app} options={Object.fromEntries(APPS.map((x) => [x.id, x.name])) as Record<AppId, string>} onChange={set("app")} />
        <Pick name="Where" value={v.platform} options={PLACES} onChange={set("platform")} />
        <Pick name="Type" value={v.kind} options={KINDS as Record<Kind, string>} onChange={set("kind")} />
        <Pick name="Status" value={v.status} options={stored?.status === "approved" ? { ...rest, approved } : rest} onChange={set("status")} />
        {input("Date", "day", "date", v.status === "running" ? "The day it began." : undefined)}
        {input("Time (India)", "time", "time", "Can stay empty.")}
      </div>
      <Field name="Wording" hint="The exact words that go out.">{(id) => <textarea id={id} rows={6} maxLength={8000} value={v.text} onChange={(e) => setV({ ...v, text: e.target.value })} className={field} style={fieldStyle} />}</Field>
      <Field name="Needs from you" hint="One line. It keeps this under “Needs you” until you empty it.">{(id) => <input id={id} maxLength={300} value={v.ask ?? ""} onChange={(e) => setV({ ...v, ask: e.target.value })} className={field} style={fieldStyle} />}</Field>
      {v.status === "running" && !v.series ? (
        <div className="grid gap-4 sm:grid-cols-3">
          {(["done", "total"] as const).map((k) => (
            <Field key={k} name={k === "done" ? "Parts done" : "Parts in all"} hint={k === "total" ? "0 shows no progress." : undefined}>{(id) => <input id={id} type="number" min={0} max={100_000} value={v.progress?.[k] ?? 0} onChange={(e) => setV({ ...v, progress: { done: 0, total: 0, ...v.progress, [k]: Number(e.target.value) } })} className={field} style={fieldStyle} />}</Field>
          ))}
        </div>
      ) : null}
      {input("Page it goes on", "where", "url", "For a comment: the video it answers.")}
      {input("Link once it is out", "link", "url")}
      <Field name="Result">{(id) => <textarea id={id} rows={2} maxLength={2000} value={v.result} onChange={(e) => setV({ ...v, result: e.target.value })} className={field} style={fieldStyle} />}</Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={a.busy} className={btn} style={solid}>Save</button>
        <button type="button" disabled={a.busy} className={btn} style={outline} onClick={() => { a.setMsg(null); onDone(); }}>Cancel</button>
        {a.note}
      </div>
    </form>
  );
}

export function NewActivity({ app, platform, today }: { app: AppId; platform: Platform; today: string }) {
  const [open, setOpen] = useState(false);
  const action = useAction();
  if (!open) return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={btn} style={solid} onClick={() => { action.setMsg(null); setOpen(true); }}>Add an activity</button>
      {action.note}
    </div>
  );
  return (
    <section aria-label="New activity" className="dash-card p-5 sm:p-6">
      <ActivityForm action={action} onDone={() => setOpen(false)} start={{ app, platform, kind: "post", title: "", text: "", where: "", day: today, time: "", status: "planned", link: "", result: "" }} />
    </section>
  );
}

/** Moves everything of one channel that isn't out yet, for when a start date slips. */
export function MoveDates({ app, platform, count }: { app: AppId; platform: Platform; count: number }) {
  const a = useAction();
  const [days, setDays] = useState("1");
  return (
    <form className="flex flex-wrap items-end gap-3" onSubmit={(e) => { e.preventDefault(); void a.run({ action: "shift", app, platform, days: Number(days) }, "Moved."); }}>
      <div className="w-56">
        <Field name={`Move all ${count} by days`} hint="Use a minus to move them earlier.">{(id) => <input id={id} type="number" min={-60} max={60} step={1} required value={days} onChange={(e) => setDays(e.target.value)} className={field} style={fieldStyle} />}</Field>
      </div>
      <button type="submit" disabled={a.busy} className={`${btn} mb-6`} style={outline}>Move dates</button>
      <span className="mb-8">{a.note}</span>
    </form>
  );
}

export function PlanEditor({ stored }: { stored: { text: string; version: number } }) {
  const action = useAction();
  const [draft, setDraft] = useState<string | null>(null);
  if (draft === null) return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={btn} style={outline} onClick={() => { action.setMsg(null); setDraft(stored.text); }}>{stored.text ? "Edit the plan" : "Write the plan"}</button>
      {action.note}
    </div>
  );
  return (
    <form className="grid gap-4" onSubmit={async (e) => { e.preventDefault(); if (await action.run({ action: "plan", plan: { text: draft }, version: stored.version }, "Saved.")) setDraft(null); }}>
      <Field name="Plan" hint="Start a line with ## for a heading and with - for a list.">{(id) => <textarea id={id} rows={24} maxLength={30000} required value={draft} onChange={(e) => setDraft(e.target.value)} className={field} style={fieldStyle} />}</Field>
      <div className="flex flex-wrap items-center gap-3">
        <button type="submit" disabled={action.busy} className={btn} style={solid}>Save</button>
        <button type="button" disabled={action.busy} className={btn} style={outline} onClick={() => { action.setMsg(null); setDraft(null); }}>Cancel</button>
        {action.note}
      </div>
    </form>
  );
}

/** The buttons under one activity, and its form when it is being changed. */
export function ActivityActions({ stored, today }: { stored: StoredActivity; today: string }) {
  const action = useAction();
  const [edit, setEdit] = useState<Partial<Activity> | null>(null);
  const { id, version, ...start } = stored;
  if (edit) return <div className="mt-4"><ActivityForm key={version} stored={stored} start={{ ...start, ...edit }} action={action} onDone={() => setEdit(null)} /></div>;
  const open = start.status === "planned" || start.status === "approved";
  const show = (e: Partial<Activity>) => { action.setMsg(null); setEdit(e); };
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2">
      {start.making ? null : start.status === "planned" && !start.text && !UNLIMITED.has(start.kind) ? <p className="w-full text-sm" style={ink2}>The wording isn&apos;t here yet, so there is nothing to approve.</p> : start.status === "planned" ? <button type="button" disabled={action.busy} className={btn} style={solid} onClick={() => action.run({ action: "approve", id, version }, "Approved.")}>Approve</button> : null}
      {open ? <button type="button" disabled={action.busy} className={btn} style={outline} onClick={() => show({ status: "done", day: start.day > today ? today : start.day })}>Mark done</button> : null}
      {open ? <button type="button" disabled={action.busy} className={btn} style={outline} onClick={() => action.run({ action: "activity", id, version, activity: { ...start, status: "skipped" } }, "Skipped.")}>Skip</button> : null}
      <button type="button" disabled={action.busy} className={btn} style={outline} onClick={() => show({})}>Edit</button>
      {action.note}
    </div>
  );
}
