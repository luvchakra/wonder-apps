"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronLeft, ChevronRight, Copy, ExternalLink, Eye, EyeOff, Loader2, Plus, X } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";
import type { Connection, SaveInput } from "@/lib/connections/schema";

const ink = { color: "#fff" };
const ink2 = { color: "var(--d-ink-2)" };
const line = { borderColor: "var(--d-line)" };
const iconBtn = "inline-flex min-h-10 min-w-10 items-center justify-center gap-1.5 rounded-lg px-2 text-xs transition-colors hover:bg-white/10 disabled:opacity-50";
const SHOWN_FOR_MS = 30_000;
const SIGN_IN = "/dashboard/login?to=connections";

type Reply = { ok?: boolean; error?: string; value?: string; signIn?: boolean };
async function call(body: object): Promise<Reply> {
  try {
    const res = await fetch("/api/dashboard/connections/entries", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const json = (await res.json().catch(() => ({}))) as Reply;
    return json.ok || json.error ? json : { error: "That didn't work. Try again." };
  } catch {
    return { error: "Network error. Try again." };
  }
}

const Problem = ({ r }: { r: Reply }) => (
  <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>
    {r.error} {r.signIn ? <a href={SIGN_IN} className="underline underline-offset-2" style={ink}>Sign in again</a> : null}
  </p>
);

const title = (c: Connection) => [c.platform, c.name].filter(Boolean).join(" · ");

/** Shared logins come after the apps. */
const byApp = (a: string, b: string) => Number(a === "Shared") - Number(b === "Shared") || a.localeCompare(b);
const textOf = (c: Connection) =>
  [c.app, title(c), c.env, c.login, c.link, c.notes, ...c.plain.flatMap((p) => [p.label, p.value]), ...c.secrets.map((s) => `${s.label} ${s.tail}`)].join(" ").toLowerCase();
type Pick = { app: string; platform: string };

/**
 * Choose an app, then a platform: everything about it stands open beside the list. A search looks
 * through every app at once. Passwords and keys are fetched one at a time, only when asked for.
 * On a phone the list and the platform take turns.
 */
export function ConnectionList({ connections: all, only }: { connections: Connection[]; only?: string }) {
  const connections = only ? all.filter((c) => c.app === only) : all;
  const apps = [...new Set(connections.map((c) => c.app))].sort(byApp);
  const platforms = [...new Set(connections.map((c) => c.platform))].sort((a, b) => a.localeCompare(b));
  const [chosenApp, setApp] = useState(only ?? "");
  const [picked, setPicked] = useState<Pick | null>(null);
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const heading = useRef<HTMLHeadingElement>(null);
  const app = apps.includes(chosenApp) ? chosenApp : (apps[0] ?? "");
  const needle = q.trim().toLowerCase();
  const found = connections.filter((c) => (needle ? textOf(c).includes(needle) : c.app === app));

  const groups = new Map<string, Pick & { list: Connection[] }>();
  for (const c of [...found].sort((a, b) => byApp(a.app, b.app) || a.platform.localeCompare(b.platform))) {
    const key = `${c.app}\n${c.platform}`;
    if (!groups.has(key)) groups.set(key, { app: c.app, platform: c.platform, list: [] });
    groups.get(key)!.list.push(c);
  }
  const shown = (picked && groups.get(`${picked.app}\n${picked.platform}`)) || [...groups.values()][0];
  const onPhone = !!picked || adding; // the platform rather than the list
  const choose = (p: Pick | null) => {
    setAdding(false);
    setPicked(p);
    if (p) requestAnimationFrame(() => heading.current?.focus({ preventScroll: window.innerWidth >= 1024 }));
  };

  return (
    <div className="grid grid-cols-1 gap-5">
      {only ? null : <div role="group" aria-label="App" className={`${onPhone ? "hidden lg:flex" : "flex"} gap-1.5 overflow-x-auto pb-1`}>
        {apps.map((a) => (
          <button key={a} type="button" aria-pressed={!needle && app === a} onClick={() => { setApp(a); setQ(""); choose(null); }} className="min-h-10 shrink-0 rounded-full px-4 text-sm" style={!needle && app === a ? solid : { background: "var(--d-card-2)", ...ink2 }}>
            {a}
          </button>
        ))}
      </div>}
      <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-[280px_minmax(0,1fr)]">
        <div className={`${onPhone ? "hidden lg:grid" : "grid"} grid-cols-1 gap-3 lg:sticky lg:top-6`}>
          <input type="search" aria-label="Search connections" placeholder={only ? "Search" : "Search every app"} value={q} onChange={(e) => { setQ(e.target.value); choose(null); }} className={field} style={fieldStyle} />
          <nav aria-label="Platforms" className="lg:max-h-[calc(100vh-11rem)] lg:overflow-y-auto">
            <ul className="grid grid-cols-1 gap-0.5">
              {[...groups.values()].map((g) => {
                const on = !adding && g === shown;
                return (
                  <li key={`${g.app} ${g.platform}`}>
                    <button type="button" aria-current={on || undefined} onClick={() => choose({ app: g.app, platform: g.platform })} className={`flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-left text-sm hover:bg-white/5 ${on ? "lg:bg-white/10" : ""}`}>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate font-medium" style={ink}>{g.platform}</span>
                        {needle ? <span className="block truncate text-xs" style={soft}>{g.app}</span> : null}
                      </span>
                      {g.list.length > 1 ? <span className="text-xs tabular-nums" style={soft}>{g.list.length}</span> : null}
                      <ChevronRight className="size-4 lg:hidden" style={soft} aria-hidden />
                    </button>
                  </li>
                );
              })}
            </ul>
            {groups.size ? null : <p className="px-3 py-2 text-sm" style={soft}>{connections.length ? "Nothing matches." : "No connections yet. Upload your spreadsheet, or add one."}</p>}
          </nav>
          <div><button type="button" className={btn} style={outline} onClick={() => { setPicked(null); setAdding(true); }} disabled={adding}><Plus className="size-4" aria-hidden /> Add a connection</button></div>
        </div>
        <section aria-label="Details" className={`${onPhone ? "grid" : "hidden lg:grid"} min-w-0 grid-cols-1 gap-4`}>
          <div className="lg:hidden"><button type="button" className={btn} style={outline} onClick={() => choose(null)}><ChevronLeft className="size-4" aria-hidden /> All platforms</button></div>
          {adding ? (
            <Card title="New connection"><Editor apps={apps} platforms={platforms} startApp={only ?? app} close={() => setAdding(false)} /></Card>
          ) : shown ? (
            <>
              <h2 ref={heading} tabIndex={-1} className="text-xl font-semibold tracking-tight outline-none" style={ink}>
                {shown.platform} <span className="font-normal" style={soft}>{shown.app}</span>
              </h2>
              {shown.list.map((c) => <Entry key={c.id} c={c} apps={apps} platforms={platforms} />)}
            </>
          ) : null}
        </section>
      </div>
    </div>
  );
}

function Entry({ c, apps, platforms }: { c: Connection; apps: string[]; platforms: string[] }) {
  const [editing, setEditing] = useState(false);
  return (
    <article className="dash-card min-w-0 p-5" aria-label={title(c)}>
      <div className="flex flex-wrap items-center gap-3">
        <h3 className="min-w-0 flex-1 break-words text-[15px] font-medium" style={ink}>
          {c.name || c.platform} {c.env ? <span className="ml-1 rounded-full px-2 py-0.5 text-xs font-normal" style={{ background: "var(--d-card-2)", ...ink2 }}>{c.env}</span> : null}
        </h3>
        {editing ? null : <button type="button" className={btn} style={ink2} onClick={() => setEditing(true)} aria-label={`Edit ${title(c)}`}>Edit</button>}
        {c.link ? (
          <a href={c.link} target="_blank" rel="noopener noreferrer" className={btn} style={solid} aria-label={`Open ${title(c)}`}>
            Open <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
      {editing ? (
        <div className="mt-4"><Editor c={c} apps={apps} platforms={platforms} close={() => setEditing(false)} /></div>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-1">
            {c.login ? <Plain label="Login" value={c.login} /> : null}
            {c.secrets.map((s) => <Secret key={s.id} connection={c.id} {...s} />)}
            {c.plain.map((p, i) => <Plain key={i} label={p.label} value={p.value} />)}
          </dl>
          {c.notes ? <p className="mt-3 max-w-3xl whitespace-pre-wrap break-words text-sm" style={ink2}>{c.notes}</p> : null}
        </>
      )}
    </article>
  );
}

const rowClass = "grid grid-cols-[1fr_auto] items-center gap-x-3 border-t py-1 first:border-t-0 sm:grid-cols-[220px_1fr_auto]";

function CopyButton({ label, get }: { label: string; get: () => Promise<string | null> }) {
  const [state, setState] = useState<"" | "busy" | "done" | "failed">("");
  return (
    <button
      type="button"
      className={iconBtn}
      style={ink2}
      disabled={state === "busy"}
      aria-label={`Copy ${label}`}
      onClick={async () => {
        setState("busy");
        try {
          const v = await get();
          if (v !== null) await navigator.clipboard.writeText(v);
          setState(v === null ? "" : "done");
        } catch {
          setState("failed");
        }
        setTimeout(() => setState((s) => (s === "busy" ? s : "")), 2500);
      }}
    >
      {state === "busy" ? <Loader2 className="size-4 animate-spin" aria-hidden /> : state === "done" ? <Check className="size-4" aria-hidden /> : <Copy className="size-4" aria-hidden />}
      <span role="status">{state === "done" ? "Copied" : state === "failed" ? "Copying was blocked" : ""}</span>
    </button>
  );
}

const Plain = ({ label, value }: { label: string; value: string }) => (
  <div className={rowClass} style={line}>
    <dt className="col-span-2 text-xs sm:col-span-1" style={soft}>{label}</dt>
    <dd className="min-w-0 whitespace-pre-wrap break-words text-sm" style={ink}>{value}</dd>
    <CopyButton label={label} get={async () => value} />
  </div>
);

function Secret({ connection, id, label, tail }: { connection: string; id: string; label: string; tail: string }) {
  const [value, setValue] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState<Reply | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined);
  useEffect(() => () => clearTimeout(timer.current), []);

  async function fetchValue(how: "view" | "copy") {
    setProblem(null);
    const r = await call({ action: "open", connection, secret: id, how });
    if (r.ok && r.value !== undefined) return r.value;
    setProblem(r);
    return null;
  }
  async function toggle() {
    clearTimeout(timer.current);
    if (value !== null) return setValue(null);
    setBusy(true);
    const v = await fetchValue("view");
    setBusy(false);
    setValue(v);
    if (v !== null) timer.current = setTimeout(() => setValue(null), SHOWN_FOR_MS);
  }
  return (
    <div className={rowClass} style={line}>
      <dt className="col-span-2 text-xs sm:col-span-1" style={soft}>{label}</dt>
      <dd className="min-w-0 whitespace-pre-wrap break-all font-mono text-sm" style={ink}>
        {value ?? <><span className="sr-only">Hidden{tail ? `, ends in ${tail}` : ""}</span><span aria-hidden>••••••••{tail}</span></>}
        {problem ? <Problem r={problem} /> : null}
      </dd>
      <div className="flex">
        <button type="button" className={iconBtn} style={ink2} onClick={() => void toggle()} disabled={busy} aria-label={`${value === null ? "Show" : "Hide"} ${label}`}>
          {busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : value === null ? <Eye className="size-4" aria-hidden /> : <EyeOff className="size-4" aria-hidden />}
        </button>
        <CopyButton label={label} get={() => fetchValue("copy")} />
      </div>
    </div>
  );
}

type Draft = Omit<SaveInput, "id" | "version" | "secrets"> & { secrets: { id: string | null; label: string; value: string }[] };
const area = "grid gap-1 text-xs";

function Editor({ c, apps, platforms, startApp = "", close }: { c?: Connection; apps: string[]; platforms: string[]; startApp?: string; close: () => void }) {
  const router = useRouter();
  const [refreshing, refresh] = useTransition();
  const [sending, setSending] = useState(false);
  const [problem, setProblem] = useState<Reply | null>(null);
  const [v, setV] = useState<Draft>(() => ({
    app: c?.app ?? startApp, platform: c?.platform ?? "", name: c?.name ?? "", env: c?.env ?? "", link: c?.link ?? "", login: c?.login ?? "", notes: c?.notes ?? "",
    plain: c?.plain ?? [],
    secrets: c ? c.secrets.map((s) => ({ id: s.id, label: s.label, value: "" })) : [{ id: null, label: "Password", value: "" }],
  }));
  const busy = sending || refreshing;
  const set = (p: Partial<Draft>) => setV((old) => ({ ...old, ...p }));
  const list = `list-${c?.id ?? "new"}`;

  async function send(body: object) {
    setSending(true);
    setProblem(null);
    const r = await call(body);
    setSending(false);
    if (!r.ok) return setProblem(r);
    close();
    refresh(() => router.refresh());
  }
  function submit(e: FormEvent) {
    e.preventDefault();
    // A new row left empty is dropped; an existing one left empty keeps its stored value.
    const secrets = v.secrets.filter((s) => s.id || s.value).map((s) => ({ id: s.id, label: s.label, value: s.value || null }));
    void send({ action: "save", connection: { ...v, secrets, id: c?.id ?? null, version: c?.version ?? 0 } });
  }
  const input = (key: "app" | "platform" | "name" | "link" | "login", label: string, extra: object = {}) => (
    <label className={area} style={soft}>{label}<input value={v[key]} onChange={(e) => set({ [key]: e.target.value })} maxLength={key === "link" ? 1000 : key === "login" ? 300 : 60} className={field} style={fieldStyle} autoComplete="off" {...extra} /></label>
  );
  return (
    <form className="grid max-w-3xl gap-4" onSubmit={submit} aria-label={c ? `Edit ${title(c)}` : "New connection"}>
      <datalist id={`${list}-apps`}>{apps.map((a) => <option key={a} value={a} />)}</datalist>
      <datalist id={`${list}-platforms`}>{platforms.map((p) => <option key={p} value={p} />)}</datalist>
      <div className="grid gap-3 sm:grid-cols-2">
        {input("app", "App", { required: true, list: `${list}-apps` })}
        {input("platform", "Platform", { required: true, list: `${list}-platforms` })}
        {input("name", "What it is for, optional")}
        <label className={area} style={soft}>Live or test<select value={v.env} onChange={(e) => set({ env: e.target.value as Draft["env"] })} className="h-10 rounded-xl border px-2 text-sm" style={fieldStyle}><option value="">Not set</option><option>Live</option><option>Test</option></select></label>
        {input("link", "Link", { type: "url", placeholder: "https://" })}
        {input("login", "Login")}
      </div>
      <Rows
        legend="Passwords and keys"
        add="Add a password or key"
        rows={v.secrets}
        onAdd={() => set({ secrets: [...v.secrets, { id: null, label: "", value: "" }] })}
        onRemove={(i) => set({ secrets: v.secrets.filter((_, j) => j !== i) })}
        onLabel={(i, label) => set({ secrets: v.secrets.map((s, j) => (j === i ? { ...s, label } : s)) })}
        onValue={(i, value) => set({ secrets: v.secrets.map((s, j) => (j === i ? { ...s, value } : s)) })}
        secret
      />
      <Rows
        legend="Other details, always visible"
        add="Add a detail"
        rows={v.plain}
        onAdd={() => set({ plain: [...v.plain, { label: "", value: "" }] })}
        onRemove={(i) => set({ plain: v.plain.filter((_, j) => j !== i) })}
        onLabel={(i, label) => set({ plain: v.plain.map((s, j) => (j === i ? { ...s, label } : s)) })}
        onValue={(i, value) => set({ plain: v.plain.map((s, j) => (j === i ? { ...s, value } : s)) })}
      />
      <label className={area} style={soft}>Notes, always visible<textarea rows={3} maxLength={8000} value={v.notes} onChange={(e) => set({ notes: e.target.value })} className={field} style={fieldStyle} /></label>
      {problem ? <Problem r={problem} /> : null}
      <div className="flex flex-wrap items-center gap-2">
        <button type="submit" className={btn} style={solid} disabled={busy}>{busy ? <Loader2 className="size-4 animate-spin" aria-hidden /> : null} Save</button>
        <button type="button" className={btn} style={ink2} onClick={close}>Cancel</button>
        {c ? (
          <button type="button" className={`${btn} ml-auto`} style={outline} disabled={busy} onClick={() => { if (confirm(`Remove ${title(c)} from ${c.app}? Its passwords and keys are wiped and can't be brought back.`)) void send({ action: "remove", id: c.id, version: c.version }); }}>
            Remove
          </button>
        ) : null}
      </div>
    </form>
  );
}

function Rows({ legend, add, rows, onAdd, onRemove, onLabel, onValue, secret = false }: {
  legend: string; add: string; rows: { id?: string | null; label: string; value: string }[]; secret?: boolean;
  onAdd: () => void; onRemove: (i: number) => void; onLabel: (i: number, v: string) => void; onValue: (i: number, v: string) => void;
}) {
  return (
    <fieldset className="grid gap-2">
      <legend className="mb-1 text-xs" style={soft}>{legend}</legend>
      {rows.map((r, i) => (
        <div key={r.id ?? `new-${i}`} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[220px_1fr_auto]">
          <input required={!secret || !!r.value} aria-label={`${legend}, name ${i + 1}`} placeholder="Name" maxLength={120} value={r.label} onChange={(e) => onLabel(i, e.target.value)} className={field} style={fieldStyle} />
          <textarea
            rows={1}
            aria-label={`${legend}, value ${i + 1}`}
            placeholder={secret && r.id ? "Stored. Type here to replace it" : "Value"}
            value={r.value}
            onChange={(e) => onValue(i, e.target.value)}
            maxLength={secret ? 20000 : 4000}
            autoComplete="off"
            spellCheck={false}
            className={`${field} col-start-1 sm:col-start-auto ${secret ? "font-mono" : ""}`}
            style={fieldStyle}
          />
          <button type="button" className={`${iconBtn} col-start-2 row-start-1 sm:col-start-auto sm:row-start-auto`} style={ink2} onClick={() => onRemove(i)} aria-label={`Remove ${r.label || "row"}`}><X className="size-4" aria-hidden /></button>
        </div>
      ))}
      <div><button type="button" className={iconBtn} style={ink2} onClick={onAdd}><Plus className="size-4" aria-hidden /> {add}</button></div>
    </fieldset>
  );
}
