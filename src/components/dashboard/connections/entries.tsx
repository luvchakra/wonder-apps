"use client";

import { useEffect, useRef, useState, useTransition, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronRight, Copy, ExternalLink, Eye, EyeOff, Loader2, Plus, X } from "lucide-react";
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

/** Everything, grouped by app. Passwords and keys are fetched one at a time, only when asked for. */
export function ConnectionList({ connections }: { connections: Connection[] }) {
  const [app, setApp] = useState("");
  const [platform, setPlatform] = useState("");
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState(false);
  const count = (list: string[]) => [...list.reduce((m, v) => m.set(v, (m.get(v) ?? 0) + 1), new Map<string, number>())].sort(([a], [b]) => a.localeCompare(b));
  const apps = count(connections.map((c) => c.app));
  const platforms = count(connections.map((c) => c.platform));
  const needle = q.trim().toLowerCase();
  const found = connections.filter(
    (c) =>
      (!app || c.app === app) &&
      (!platform || c.platform === platform) &&
      (!needle || [c.app, title(c), c.env, c.login, c.link, c.notes, ...c.plain.flatMap((p) => [p.label, p.value]), ...c.secrets.map((s) => s.label)].join(" ").toLowerCase().includes(needle)),
  );
  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search connections" placeholder="Search by platform, login or setting" value={q} onChange={(e) => setQ(e.target.value)} className={`${field} max-w-xs`} style={fieldStyle} />
        <select aria-label="Platform" value={platform} onChange={(e) => setPlatform(e.target.value)} className="h-10 rounded-xl border px-2 text-sm" style={fieldStyle}>
          <option value="">All platforms</option>
          {platforms.map(([p, n]) => <option key={p} value={p}>{p} ({n})</option>)}
        </select>
        <button type="button" className={btn} style={outline} onClick={() => setAdding(true)} disabled={adding}><Plus className="size-4" aria-hidden /> Add a connection</button>
      </div>
      <div role="group" aria-label="App" className="flex gap-1.5 overflow-x-auto pb-1">
        {[["", connections.length] as const, ...apps].map(([a, n]) => (
          <button key={a} type="button" aria-pressed={app === a} onClick={() => setApp(a)} className="min-h-10 shrink-0 rounded-full px-3.5 text-sm tabular-nums" style={app === a ? solid : { background: "var(--d-card-2)", ...ink2 }}>
            {a || "All apps"} {n}
          </button>
        ))}
      </div>
      {adding ? (
        <Card title="New connection"><Editor apps={apps.map(([a]) => a)} platforms={platforms.map(([p]) => p)} startApp={app} close={() => setAdding(false)} /></Card>
      ) : null}
      {apps.map(([a]) => {
        const list = found.filter((c) => c.app === a);
        return list.length ? (
          <Card key={a} title={a} hint={[...new Set(list.map((c) => c.platform))].join(", ")}>
            <ul>{list.map((c) => <Entry key={c.id} c={c} apps={apps.map(([x]) => x)} platforms={platforms.map(([p]) => p)} />)}</ul>
          </Card>
        ) : null;
      })}
      {found.length ? null : <p className="text-sm" style={soft}>{connections.length ? "Nothing matches." : "No connections yet. Upload your spreadsheet below, or add one."}</p>}
    </>
  );
}

function Entry({ c, apps, platforms }: { c: Connection; apps: string[]; platforms: string[] }) {
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const panel = `connection-${c.id}`;
  return (
    <li className="border-t first:border-t-0" style={line}>
      <div className="flex items-center gap-3 py-1.5">
        <button type="button" aria-expanded={open} aria-controls={panel} onClick={() => setOpen(!open)} className="flex min-h-11 min-w-0 flex-1 items-center gap-3 text-left">
          <ChevronRight className={`size-4 shrink-0 transition-transform motion-reduce:transition-none ${open ? "rotate-90" : ""}`} style={soft} aria-hidden />
          <span className="min-w-0 flex-1 sm:grid sm:grid-cols-2 sm:gap-4">
            <span className="block break-words text-sm font-medium" style={ink}>
              {title(c)} {c.env ? <span className="ml-1 rounded-full px-2 py-0.5 text-xs font-normal" style={{ background: "var(--d-card-2)", ...ink2 }}>{c.env}</span> : null}
            </span>
            <span className="block truncate text-sm" style={ink2}>{c.login}</span>
          </span>
        </button>
        {c.link ? (
          <a href={c.link} target="_blank" rel="noopener noreferrer" className={btn} style={outline} aria-label={`Open ${title(c)}`}>
            Open <ExternalLink className="size-3.5" aria-hidden />
          </a>
        ) : null}
      </div>
      {open ? (
        <div id={panel} className="pb-5 sm:pl-7">
          {editing ? (
            <Editor c={c} apps={apps} platforms={platforms} close={() => setEditing(false)} />
          ) : (
            <>
              <dl className="grid grid-cols-1">
                {c.login ? <Plain label="Login" value={c.login} /> : null}
                {c.secrets.map((s) => <Secret key={s.id} connection={c.id} id={s.id} label={s.label} />)}
                {c.plain.map((p, i) => <Plain key={i} label={p.label} value={p.value} />)}
              </dl>
              {c.notes ? <p className="mt-3 max-w-3xl whitespace-pre-wrap break-words text-sm" style={ink2}>{c.notes}</p> : null}
              <div className="mt-3 flex flex-wrap items-center gap-3">
                <button type="button" className={btn} style={outline} onClick={() => setEditing(true)}>Edit</button>
                <span className="text-xs" style={soft}>{c.updatedBy}, {new Date(c.updatedAt).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" })}</span>
              </div>
            </>
          )}
        </div>
      ) : null}
    </li>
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

function Secret({ connection, id, label }: { connection: string; id: string; label: string }) {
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
        {value ?? <span aria-label="Hidden">••••••••</span>}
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
    secrets: c ? c.secrets.map((s) => ({ ...s, value: "" })) : [{ id: null, label: "Password", value: "" }],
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
