"use client";

import { useState, useTransition, type ReactNode } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import type { Edit, RecordOf } from "@/lib/plans/schema";
import { day, type Item } from "@/lib/plans/items";
import { OWNER, STATUS, TASK_STATUS, ticketNumber } from "@/lib/plans/tickets";

/* Forms for the founder's plans. Every save names the version it was based on, so two open
   tabs (or Claude working at the same time) can't silently overwrite each other. */

export const btn = "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium disabled:opacity-50";
export const solid = { background: "#fff", color: "#0c0c0e" };
export const outline = { border: "1px solid var(--d-line)", color: "#fff" };
export const field = "w-full rounded-xl border bg-transparent px-3 py-2 text-sm outline-none focus:ring-2";
export const fieldStyle = { borderColor: "var(--d-line)", color: "#fff", background: "var(--d-card-2)" };
export const soft = { color: "var(--d-ink-3)" };

type Reply = { ok?: boolean; error?: string; id?: string; version?: number; counts?: { added: number; refreshed: number; kept: number } };

export function useSave() {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition(); // controls stay off until the page shows what was saved
  const busy = sending || refreshing;
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send(body: object, done = "Saved."): Promise<Reply | null> {
    setSending(true);
    setMsg(null);
    try {
      const res = await fetch("/api/dashboard/plans", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json().catch(() => ({}))) as Reply;
      if (!json.ok) {
        setMsg({ ok: false, text: json.error ?? "That didn't save. Try again." });
        return null;
      }
      setMsg({ ok: true, text: done });
      startRefresh(() => router.refresh());
      return json;
    } catch {
      setMsg({ ok: false, text: "Network error. Nothing was saved." });
      return null;
    } finally {
      setSending(false);
    }
  }
  const save = (edit: Edit, done?: string) => send({ action: "edit", edit }, done);
  const note = (
    <span role={msg && !msg.ok ? "alert" : "status"} className="text-sm" style={{ color: msg && !msg.ok ? "#ff9a8a" : "var(--d-ink-2)" }}>
      {busy ? <Loader2 className="inline size-4 animate-spin" aria-label="Saving" /> : msg?.text}
    </span>
  );
  return { busy, send, save, note, setMsg };
}

/**
 * What is being typed, against the saved record it started from. When a newer version arrives,
 * fields the person hasn't touched follow it and typed ones are kept. If the same field changed
 * on both sides, the old base stays, so the save is refused instead of overwriting the other change.
 */
export function useRecord<R extends { id: string; version: number }, K extends keyof R & string>(collection: Edit["collection"], rec: R, keys: readonly K[]) {
  const { busy, save: send, note } = useSave();
  const pick = (r: R) => Object.fromEntries(keys.map((k) => [k, r[k]])) as Pick<R, K>;
  const [base, setBase] = useState(rec);
  const [v, setV] = useState(() => pick(rec));
  if (rec.version > base.version && keys.every((k) => v[k] === base[k] || v[k] === rec[k] || rec[k] === base[k])) {
    setV(Object.fromEntries(keys.map((k) => [k, v[k] === base[k] ? rec[k] : v[k]])) as Pick<R, K>);
    setBase(rec);
  }
  const changed = Object.fromEntries(keys.filter((k) => v[k] !== base[k]).map((k) => [k, v[k]])) as Partial<Pick<R, K>>;
  async function save(patch: Edit["patch"], done?: string) {
    const r = await send({ collection, id: rec.id, version: base.version, patch } as Edit, done);
    if (r?.version) setBase((b) => ({ ...b, ...patch, version: r.version! }));
    return r;
  }
  return { base, v, busy, note, save, set: (p: Partial<Pick<R, K>>) => setV((old) => ({ ...old, ...p })), changed, dirty: Object.keys(changed).length > 0 };
}

const TABS = {
  Plans: [
    ["/dashboard/plans", "Go live"],
    ["/dashboard/plans/market", "Go to market"],
    ["/dashboard/plans/shortlist", "Shortlist"],
    ["/dashboard/plans/documents", "Documents"],
    ["/dashboard/plans/backlog", "Backlog"],
  ],
  Tickets: [
    ["/dashboard/tickets", "List"],
    ["/dashboard/tickets/board", "Kanban board"],
    ["/dashboard/tickets/map", "What blocks what"],
    ["/dashboard/tickets/changes", "Change requests"],
  ],
} as const;

export function PlanTabs({ section }: { section: keyof typeof TABS }) {
  const path = usePathname();
  return (
    <nav aria-label={section} className="flex gap-1.5 overflow-x-auto">
      {TABS[section].map(([href, label], i) => {
        const on = i === 0 ? path === href : path.startsWith(href);
        return (
          <Link key={href} href={href} aria-current={on ? "page" : undefined} className="shrink-0 rounded-full px-4 py-2 text-sm" style={{ background: on ? "#fff" : "var(--d-card)", color: on ? "#0c0c0e" : "var(--d-ink-2)" }}>
            {label}
          </Link>
        );
      })}
    </nav>
  );
}

export function ItemRow({ item, appName }: { item: Item; appName?: string }) {
  const { busy, save, note } = useSave();
  const at = { collection: item.collection, id: item.id, version: item.version };
  return (
    <li className="border-t py-3.5 first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
      <p className="text-sm font-medium" style={{ color: item.status === "done" ? "var(--d-ink-2)" : "#fff" }}>{item.title}</p>
      <p className="mt-1 text-xs" style={soft}>
        {item.collection === "issues" ? <><Link href={`/dashboard/tickets/${ticketNumber(item.id)}`} className="underline underline-offset-2">{ticketNumber(item.id)}</Link> · </> : null}
        {[OWNER[item.owner], appName, item.first ? "Fix first" : "", item.due ? day(item.due) : ""].filter(Boolean).join(" · ")}
      </p>
      {item.text ? <p className="mt-1.5 text-sm" style={{ color: "var(--d-ink-2)" }}>{item.text}</p> : null}
      {item.why ? (
        <details className="mt-1.5 text-sm" style={{ color: "var(--d-ink-2)" }}>
          <summary className="cursor-pointer text-xs" style={soft}>Why it matters</summary>
          <p className="mt-1">{item.why}</p>
        </details>
      ) : null}
      <div className="mt-2.5 flex flex-wrap items-center gap-2">
        <select
          aria-label={`Status of ${item.title}`}
          value={item.status}
          disabled={busy}
          onChange={(e) => void save({ ...at, patch: { status: e.target.value as keyof typeof TASK_STATUS } })}
          className="h-10 rounded-xl border px-2 text-sm"
          style={fieldStyle}
        >
          {Object.entries(item.collection === "issues" ? STATUS : TASK_STATUS).map(([k, v]) => <option key={k} value={k}>{v}</option>)}
        </select>
        <select
          aria-label={`Where ${item.title} is shown`}
          value={item.focus}
          disabled={busy}
          onChange={(e) => void save({ ...at, patch: { focus: e.target.value as Item["focus"] } }, "Moved.")}
          className="h-10 rounded-xl border px-2 text-sm"
          style={fieldStyle}
        >
          <option value="live">Go live</option>
          <option value="market">Go to market</option>
          <option value="">Backlog</option>
        </select>
        {note}
      </div>
    </li>
  );
}

export function DecisionForm({ d }: { d: RecordOf<"decisions"> }) {
  const { v, set, dirty, busy, save, note } = useRecord("decisions", d, ["note"]);
  return (
    <fieldset className="border-t py-4 first:border-t-0" style={{ borderColor: "var(--d-line)" }} disabled={busy}>
      <legend className="float-left w-full text-sm font-medium" style={{ color: "#fff" }}>{d.q}</legend>
      <p className="clear-both pt-1 text-sm" style={{ color: "var(--d-ink-2)" }}>{d.why}</p>
      <div className="mt-2 grid gap-1">
        {d.options.map((o) => (
          <label key={o} className="flex min-h-10 cursor-pointer items-center gap-2.5 text-sm" style={{ color: "#fff" }}>
            <input type="radio" name={`decision-${d.id}`} checked={d.answer === o} onChange={() => void save({ answer: o }, "Answer saved.")} className="size-4" />
            {o}
          </label>
        ))}
      </div>
      <Note label={`Note on: ${d.q}`} value={v.note} onChange={(note) => set({ note })} />
      <div className="mt-2 flex items-center gap-3">
        <button type="button" className={btn} style={outline} disabled={!dirty} onClick={() => void save({ note: v.note }, "Note saved.")}>Save note</button>
        {note}
      </div>
    </fieldset>
  );
}

function Note({ label, value, onChange }: { label: string; value: string; onChange: (v: string) => void }) {
  return <textarea aria-label={label} placeholder="Add a note" rows={2} maxLength={2000} value={value} onChange={(e) => onChange(e.target.value)} className={`${field} mt-2`} style={fieldStyle} />;
}

const APPROVAL = { pending: { t: "Waiting for your answer", c: "#fab219" }, approved: { t: "Approved", c: "#0ca30c" }, declined: { t: "Not approved", c: "#e66767" } } as const;
function ApprovalMark({ status, pending = APPROVAL.pending.t }: { status: keyof typeof APPROVAL; pending?: string }) {
  return (
    <span className="inline-flex items-center gap-1.5 text-xs" style={{ color: "var(--d-ink-2)" }}>
      <span className="size-2 rounded-full" style={{ background: APPROVAL[status].c }} aria-hidden />
      {status === "pending" ? pending : APPROVAL[status].t}
    </span>
  );
}

/** Approve, decline or save the wording. Approving saves the words on screen, so the approval always covers them. */
function ApprovalButtons({ status, dirty, busy, valid, act }: { status: keyof typeof APPROVAL; dirty: boolean; busy: boolean; valid: boolean; act: (s?: "approved" | "declined") => void }) {
  return (
    <>
      <button type="button" className={btn} style={solid} disabled={busy || !valid || (status === "approved" && !dirty)} onClick={() => act("approved")}>{dirty ? "Save and approve" : "Approve"}</button>
      <button type="button" className={btn} style={outline} disabled={busy || !valid || !dirty} onClick={() => act()}>Save, decide later</button>
      <button type="button" className={btn} style={{ color: "var(--d-ink-2)" }} disabled={busy || !valid || (status === "declined" && !dirty)} onClick={() => act("declined")}>Don&apos;t use it</button>
    </>
  );
}

export function DraftForm({ d }: { d: RecordOf<"drafts"> }) {
  const { v, set, changed, dirty, busy, save, note } = useRecord("drafts", d, ["subject", "body", "note"]);
  const act = (status?: "approved" | "declined") =>
    void save(
      { ...changed, ...(status ? { subject: v.subject, body: v.body, status } : {}) },
      status === "approved" ? "Approved. Nothing has been sent." : "Saved.",
    );
  return (
    <article className="border-t py-5 first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium" style={{ color: "#fff" }}>{d.title}</h3>
        <ApprovalMark status={d.status} />
      </div>
      {d.subject || v.subject ? <input aria-label={`Subject of ${d.title}`} value={v.subject} maxLength={300} onChange={(e) => set({ subject: e.target.value })} className={`${field} mt-3`} style={fieldStyle} /> : null}
      <textarea aria-label={`Text of ${d.title}`} value={v.body} rows={Math.min(18, v.body.split("\n").length + 5)} maxLength={20_000} onChange={(e) => set({ body: e.target.value })} className={`${field} mt-2 leading-relaxed`} style={fieldStyle} />
      <Note label={`Note on ${d.title}`} value={v.note} onChange={(note) => set({ note })} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ApprovalButtons status={d.status} dirty={dirty} busy={busy} valid={!!v.body.trim()} act={act} />
        {note}
      </div>
    </article>
  );
}

export function PriceForm({ p }: { p: RecordOf<"prices"> }) {
  const { v, set, changed, dirty, busy, save, note } = useRecord("prices", p, ["amount", "detail", "note"]);
  const act = (status?: "approved" | "declined") =>
    void save({ ...changed, ...(status ? { amount: v.amount, detail: v.detail, status } : {}) }, status === "approved" ? "Approved. No live price has changed." : "Saved.");
  return (
    <article className="border-t py-5 first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)" }}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="text-sm font-medium" style={{ color: "#fff" }}>{p.title}</h3>
        <ApprovalMark status={p.status} pending="Not set yet" />
      </div>
      <input aria-label={`Price: ${p.title}`} value={v.amount} maxLength={100} onChange={(e) => set({ amount: e.target.value })} className={`${field} mt-3 max-w-xs`} style={fieldStyle} />
      <textarea aria-label={`Terms of ${p.title}`} value={v.detail} rows={3} maxLength={2000} onChange={(e) => set({ detail: e.target.value })} className={`${field} mt-2 leading-relaxed`} style={fieldStyle} />
      <Note label={`Note on ${p.title}`} value={v.note} onChange={(note) => set({ note })} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <ApprovalButtons status={p.status} dirty={dirty} busy={busy} valid={!!v.amount.trim()} act={act} />
        {note}
      </div>
    </article>
  );
}

type FieldDef = { key: string; label: string; type?: "date" };

/** A small table of facts with an Edit button that turns it into a form. */
function EditableFacts({ title, values, fields, version, onSave, busy, note }: { title: string; values: Record<string, string>; fields: FieldDef[]; version: number; onSave: (v: Record<string, string>, version: number) => Promise<unknown>; busy: boolean; note: ReactNode }) {
  const [open, setOpen] = useState(false);
  const [v, setV] = useState(values);
  const [from, setFrom] = useState(version); // the version the open form started from
  if (!open)
    return (
      <>
        <dl className="grid gap-2.5 text-sm">
          {fields.map((f) => (
            <div key={f.key} className="grid gap-0.5 sm:grid-cols-[150px_1fr] sm:gap-3">
              <dt style={soft}>{f.label}</dt>
              <dd style={{ color: "#fff" }}>{(f.type === "date" ? day(values[f.key]) : values[f.key]) || "Not set"}</dd>
            </div>
          ))}
        </dl>
        <div className="mt-3 flex items-center gap-3">
          <button type="button" className={btn} style={outline} aria-label={`Edit ${title}`} onClick={() => { setV(values); setFrom(version); setOpen(true); }}>Edit</button>
          {note}
        </div>
      </>
    );
  return (
    <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await onSave(v, from)) setOpen(false); }}>
      {fields.map((f) => (
        <label key={f.key} className="grid gap-1 text-xs" style={soft}>
          {f.label}
          {f.type === "date" ? (
            <input type="date" value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className={field} style={fieldStyle} />
          ) : (
            <textarea rows={2} maxLength={500} value={v[f.key]} onChange={(e) => setV({ ...v, [f.key]: e.target.value })} className={field} style={fieldStyle} />
          )}
        </label>
      ))}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={btn} style={solid} disabled={busy}>Save</button>
        <button type="button" className={btn} style={{ color: "var(--d-ink-2)" }} onClick={() => setOpen(false)}>Cancel</button>
        {note}
      </div>
    </form>
  );
}

export function GoLiveFacts({ b }: { b: RecordOf<"businesses"> }) {
  const { busy, save, note } = useSave();
  const values = b.golive ?? { safe: "", charge: "", gate: "" };
  return (
    <EditableFacts
      title={`${b.name} dates`}
      values={values}
      fields={[{ key: "safe", label: "Safe to use", type: "date" }, { key: "charge", label: "Can charge", type: "date" }, { key: "gate", label: "Charge only when" }]}
      busy={busy}
      note={note}
      version={b.version}
      onSave={(v, version) => save({ collection: "businesses", id: b.id, version, patch: { golive: v as typeof values } })}
    />
  );
}

export function MarketFacts({ b }: { b: RecordOf<"businesses"> }) {
  const { busy, save, note } = useSave();
  const values = b.gtm ?? { who: "", offer: "", channel: "", weekly: "", gate: "", stop: "" };
  return (
    <EditableFacts
      title={`${b.name} plan`}
      values={values}
      fields={[{ key: "who", label: "First customers" }, { key: "offer", label: "Offer" }, { key: "channel", label: "Where to find them" }, { key: "weekly", label: "Every week" }, { key: "gate", label: "Launch only if" }, { key: "stop", label: "Rethink if" }]}
      busy={busy}
      note={note}
      version={b.version}
      onSave={(v, version) => save({ collection: "businesses", id: b.id, version, patch: { gtm: v as typeof values } })}
    />
  );
}

export function DocumentEditor({ d, children }: { d: RecordOf<"documents">; children: ReactNode }) {
  const { base, v, set, dirty, busy, save, note } = useRecord("documents", d, ["markdown"]);
  const [open, setOpen] = useState(false);
  if (!open)
    return (
      <>
        <div className="mb-4 flex items-center gap-3">
          <button type="button" className={btn} style={outline} onClick={() => setOpen(true)}>Edit this document</button>
          {note}
        </div>
        {children}
      </>
    );
  return (
    <form className="grid gap-3" onSubmit={async (e) => { e.preventDefault(); if (await save({ markdown: v.markdown })) setOpen(false); }}>
      <p className="text-xs" style={soft}>## starts a section, - a list item, **bold**. Earlier versions are kept.</p>
      <textarea aria-label={`Text of ${d.title}`} value={v.markdown} maxLength={150_000} onChange={(e) => set({ markdown: e.target.value })} className={`${field} min-h-[65dvh] font-mono leading-relaxed`} style={fieldStyle} />
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={btn} style={solid} disabled={busy || !v.markdown.trim() || !dirty}>Save</button>
        <button type="button" className={btn} style={{ color: "var(--d-ink-2)" }} onClick={() => { set({ markdown: base.markdown }); setOpen(false); }}>Cancel</button>
        {note}
      </div>
    </form>
  );
}

export function FirmRow({ f }: { f: RecordOf<"firms"> }) {
  const { v, set, dirty, busy, save, note } = useRecord("firms", f, ["note"]);
  const site = f.website && /^https?:\/\//.test(f.website) ? f.website : null;
  return (
    <li className="grid gap-3 border-t py-4 first:border-t-0 lg:grid-cols-[1fr_300px]" style={{ borderColor: "var(--d-line)", opacity: f.mark === "skip" ? 0.6 : 1 }}>
      <div className="min-w-0 text-sm" style={{ color: "var(--d-ink-2)" }}>
        <p className="font-medium" style={{ color: "#fff" }}>{f.name}</p>
        <p className="mt-0.5 text-xs" style={soft}>{[f.trade, f.city, f.group].filter(Boolean).join(" · ")}</p>
        {f.shows ? <p className="mt-1.5">{f.shows}</p> : null}
        {f.contracts ? <p className="mt-1">Yearly contracts on site: {f.contracts}</p> : null}
        <p className="mt-1 break-words">{[f.email, f.phone].filter(Boolean).join(" · ")}</p>
        {site ? <a href={site} target="_blank" rel="noopener noreferrer" className="mt-1 inline-block break-all underline underline-offset-2">{site.replace(/^https?:\/\/(www\.)?/, "").replace(/\/$/, "")}</a> : null}
      </div>
      <div className="grid content-start gap-2">
        <select aria-label={`Your view of ${f.name}`} value={f.mark} disabled={busy} onChange={(e) => void save({ mark: e.target.value as "" | "keep" | "skip" })} className="h-10 rounded-xl border px-2 text-sm" style={fieldStyle}>
          <option value="">Not reviewed</option>
          <option value="keep">Keep</option>
          <option value="skip">Leave out</option>
        </select>
        <input aria-label={`Note on ${f.name}`} placeholder="Add a note" maxLength={2000} value={v.note} onChange={(e) => set({ note: e.target.value })} className={field} style={fieldStyle} />
        <div className="flex items-center gap-3">
          <button type="button" className={btn} style={outline} disabled={busy || !dirty} onClick={() => void save({ note: v.note }, "Note saved.")}>Save note</button>
          {note}
        </div>
      </div>
    </li>
  );
}

const GROUPS = [["live", "Next for go-live"], ["market", "Next for go-to-market"], ["later", "Not needed for launch"]] as const;

export function Backlog({ items, apps }: { items: Item[]; apps: { id: string; name: string }[] }) {
  const [q, setQ] = useState("");
  const [app, setApp] = useState("");
  const [done, setDone] = useState(false);
  const name = (id: string) => apps.find((a) => a.id === id)?.name ?? id;
  const needle = q.trim().toLowerCase();
  const list = items.filter((i) => !i.focus && (!app || i.app === app) && (done || i.status !== "done") && (!needle || `${i.title} ${i.text} ${i.why}`.toLowerCase().includes(needle)));
  return (
    <>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search the backlog" placeholder="Search the backlog" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} max-w-xs`} style={fieldStyle} />
        <select aria-label="App" value={app} onChange={(e) => setApp(e.target.value)} className="h-10 rounded-xl border px-2 text-sm" style={fieldStyle}>
          <option value="">All apps</option>
          {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
        <label className="flex min-h-10 items-center gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}>
          <input type="checkbox" checked={done} onChange={(e) => setDone(e.target.checked)} className="size-4" /> Show done
        </label>
      </div>
      {GROUPS.map(([g, title]) => {
        const rows = list.filter((i) => i.group === g);
        return rows.length ? (
          <details key={g} open={needle || app ? true : undefined} className="dash-md-section dash-md">
            <summary>{title} ({rows.length})</summary>
            <ul className="!list-none !pl-0">
              {rows.map((i) => {
                const same = i.sameAs ? items.find((x) => x.id === i.sameAs) : null;
                return same ? (
                  <li key={`${i.collection}/${i.id}`} className="border-t py-3 text-sm first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
                    <span style={{ color: "#fff" }}>{i.title}</span> is tracked as “{same.title}”.
                  </li>
                ) : (
                  <ItemRow key={`${i.collection}/${i.id}`} item={i} appName={name(i.app)} />
                );
              })}
            </ul>
          </details>
        ) : null;
      })}
      {list.length ? null : <p className="text-sm" style={soft}>Nothing in the backlog matches.</p>}
    </>
  );
}

export function AddTask({ apps }: { apps: { id: string; name: string }[] }) {
  const { busy, send, note } = useSave();
  const [title, setTitle] = useState("");
  const [biz, setBiz] = useState(apps[0]?.id ?? "hub");
  const [owner, setOwner] = useState("claude");
  const [due, setDue] = useState("");
  return (
    <form
      className="flex flex-wrap items-center gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (await send({ action: "add", task: { title, biz, owner, due } }, "Added, under “Not needed for launch”.")) setTitle("");
      }}
    >
      <input aria-label="Task" placeholder="What needs doing" required maxLength={300} value={title} onChange={(e) => setTitle(e.target.value)} className={`${field} max-w-md`} style={fieldStyle} />
      <select aria-label="App for the task" value={biz} onChange={(e) => setBiz(e.target.value)} className="h-10 rounded-xl border px-2 text-sm" style={fieldStyle}>
        {apps.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
      </select>
      <select aria-label="Owner" value={owner} onChange={(e) => setOwner(e.target.value)} className="h-10 rounded-xl border px-2 text-sm" style={fieldStyle}>
        <option value="claude">Claude</option>
        <option value="you">You</option>
        <option value="pro">CA or lawyer</option>
      </select>
      <input type="date" aria-label="Due, optional" value={due} onChange={(e) => setDue(e.target.value)} className="h-10 rounded-xl border px-2 text-sm" style={fieldStyle} />
      <button type="submit" className={btn} style={solid} disabled={busy || !title.trim()}>Add task</button>
      {note}
    </form>
  );
}

export function ImportForm() {
  const { busy, send, note, setMsg } = useSave();
  const [file, setFile] = useState<File | null>(null);
  const [counts, setCounts] = useState<Reply["counts"] | null>(null);
  return (
    <form
      className="flex flex-wrap items-center gap-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!file) return;
        let data: unknown;
        try {
          data = JSON.parse(await file.text());
        } catch {
          return setMsg({ ok: false, text: "That file can't be read as a plans file." });
        }
        const r = await send({ action: "import", file: data }, "Loaded.");
        if (r?.counts) setCounts(r.counts);
      }}
    >
      <input type="file" aria-label="Plans file" accept=".json,application/json" onChange={(e) => setFile(e.target.files?.[0] ?? null)} className="text-sm" style={{ color: "var(--d-ink-2)" }} />
      <button type="submit" className={btn} style={solid} disabled={!file || busy}>Load the file</button>
      {note}
      {counts ? <span className="text-sm" style={{ color: "var(--d-ink-2)" }}>{counts.added} added, {counts.refreshed} updated, {counts.kept} left as they were.</span> : null}
    </form>
  );
}
