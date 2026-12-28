"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Redo2, Undo2 } from "lucide-react";
import { btn, field, fieldStyle, outline, solid } from "@/components/dashboard/plans/client";

/** Asks for the page again every 30 seconds while a change is moving and someone is looking, for at most 15 minutes: a tab left open costs server time. */
export function KeepFresh({ on }: { on: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    const until = Date.now() + 15 * 60_000;
    const t = setInterval(() => {
      if (Date.now() > until) clearInterval(t);
      else if (document.visibilityState === "visible") router.refresh();
    }, 30_000);
    return () => clearInterval(t);
  }, [on, router]);
  return null;
}

/** Sends one action and refreshes the page, or says why it failed. */
function useSend() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function send(body: object, then?: (json: { id?: number }) => void) {
    setBusy(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/releases", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; id?: number };
      if (json.ok) {
        then?.(json);
        router.refresh();
      } else setError(json.error ?? "That didn't save. Try again.");
    } catch {
      setError("Network error. Nothing was saved.");
    }
    setBusy(false);
  }
  return { busy, send, note: error ? <p role="alert" className="text-sm" style={{ color: "#ff9a8a" }}>{error}</p> : null };
}

const ink2 = { color: "var(--d-ink-2)" };
const ink3 = { color: "var(--d-ink-3)" };
/** A button that does something, on a page of rows that only open. */
const action = { background: "rgba(57,135,229,0.22)", border: "1px solid rgba(57,135,229,0.65)", color: "#fff" };

export function AnswerForm({ id }: { id: number }) {
  const { busy, send, note: error } = useSend();
  const [note, setNote] = useState("");
  return (
    <div className="mt-5 border-t pt-5" style={{ borderColor: "var(--d-line)" }}>
      <label htmlFor="note" className="text-sm" style={ink2}>Comment (optional)</label>
      <textarea id="note" rows={2} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} className={`${field} mt-1.5`} style={fieldStyle} />
      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button type="button" className={btn} style={solid} disabled={busy} onClick={() => void send({ action: "answer", id, answer: "approved", note })}>Approve and go live</button>
        <button type="button" className={btn} style={outline} disabled={busy} onClick={() => void send({ action: "answer", id, answer: "rejected", note })}>Reject</button>
        {error}
      </div>
      <p className="mt-3 text-xs" style={ink3}>If you reject it, the live site stays as it is.</p>
    </div>
  );
}

export type Target = { id: number; version: string; title: string; when: string; /** Changes to stored data made since that the older version may not understand. */ risky: string[]; /** What must be done before going back this far. */ first: string[] };

/** Puts an earlier version back: choose it (the last one is chosen already), then confirm. After a rollback, `newer` goes back up the same way. */
export function RollBack({ app, appName, now, targets, newer }: { app: string; appName: string; now: string; targets: Target[]; newer?: Pick<Target, "id" | "version" | "title"> }) {
  const router = useRouter();
  const { busy, send, note: error } = useSend();
  const [open, setOpen] = useState<"back" | "forward" | null>(null);
  const [to, setTo] = useState(targets[0]?.id);
  const [why, setWhy] = useState("");
  const [done, setDone] = useState<number>();
  const t = targets.find((x) => x.id === to) ?? targets[0];
  if (!t && !newer) return null;
  const go = (id: number) => void send({ action: "rollback", app, to: id, note: why }, (r) => r.id && router.push(`/dashboard/tickets/changes/${r.id}`));
  if (!open)
    return (
      <div className="flex flex-wrap gap-2">
        {newer ? <button type="button" className={btn} style={solid} onClick={() => setOpen("forward")}><Redo2 className="size-4" aria-hidden />Put {newer.version} back</button> : null}
        {t ? <button type="button" className={btn} style={action} onClick={() => setOpen("back")}><Undo2 className="size-4" aria-hidden />Roll back to {t.version}</button> : null}
      </div>
    );
  if (open === "forward" && newer)
    return (
      <div className="grid w-full max-w-xl grid-cols-1 gap-3 rounded-2xl p-4 text-sm" style={{ background: "var(--d-card-2)", ...ink2 }}>
        <p className="font-semibold" style={{ color: "#fff" }}>Put {newer.version} of {appName} back on the live site, in place of {now}?</p>
        <p>{newer.version}: {newer.title}</p>
        <p>It takes a few seconds. The live site is then checked.</p>
        <div className="flex flex-wrap items-center gap-2">
          <button type="button" className={btn} style={solid} disabled={busy} onClick={() => go(newer.id)}>{busy ? "Starting…" : `Put ${newer.version} back`}</button>
          <button type="button" className={btn} style={outline} disabled={busy} onClick={() => setOpen(null)}>Cancel</button>
          {error}
        </div>
      </div>
    );
  if (!t) return null;
  return (
    <div className="grid w-full max-w-xl grid-cols-1 gap-3 rounded-2xl p-4 text-sm" style={{ background: "var(--d-card-2)", ...ink2 }}>
      <p className="font-semibold" style={{ color: "#fff" }}>Roll {appName} back from {now} to {t.version}?</p>
      {targets.length > 1 ? (
        <label className="grid gap-1.5">Version to go back to
          <select value={t.id} onChange={(e) => setTo(Number(e.target.value))} className={field} style={fieldStyle}>
            {targets.map((x) => <option key={x.id} value={x.id}>{x.version}, live {x.when}: {x.title}</option>)}
          </select>
        </label>
      ) : <p>{t.version}, live {t.when}: {t.title}</p>}
      <p>{t.id === targets[0].id ? "It takes a few seconds." : "It takes a few minutes, because a version this old has to be built again first."} The live site is then checked, and the tickets it undoes open again. Stored data stays as it is.</p>
      {t.risky.length ? (
        <p className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" style={{ color: "var(--d-warn)" }} aria-hidden /><span>{t.risky.join(" and ")} changed how data is stored in a way {t.version} may not understand. Going back could break the site further.</span></p>
      ) : null}
      {t.first.length ? (
        <div className="grid gap-2 rounded-xl border p-3" style={{ borderColor: "var(--d-warn)" }}>
          <p className="flex gap-2 font-semibold" style={{ color: "#fff" }}><AlertTriangle className="mt-0.5 size-4 shrink-0" style={{ color: "var(--d-warn)" }} aria-hidden />Read this first</p>
          {t.first.map((w) => <p key={w}>{w}</p>)}
          <label className="flex min-h-11 items-center gap-3"><input type="checkbox" className="size-5 shrink-0" checked={done === t.id} onChange={(e) => setDone(e.target.checked ? t.id : undefined)} />I have read this, and anything it asks for is done</label>
        </div>
      ) : null}
      <label className="grid gap-1.5">What went wrong (optional)
        <textarea rows={2} maxLength={2000} value={why} onChange={(e) => setWhy(e.target.value)} className={field} style={fieldStyle} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} style={solid} disabled={busy || (t.first.length > 0 && done !== t.id)} onClick={() => go(t.id)}>{busy ? "Starting…" : `Roll back to ${t.version}`}</button>
        <button type="button" className={btn} style={outline} disabled={busy} onClick={() => setOpen(null)}>Cancel</button>
        {error}
      </div>
    </div>
  );
}

type Settings = { tests: boolean; holds: boolean; live: boolean };

/** What runs around an app's releases. Each switch saves at once. */
export function TestSettings({ app, now, shortSet, changed, history }: { app: string; now: Settings; shortSet: boolean; changed: string; history: string[] }) {
  const { busy, send, note: error } = useSend();
  const save = (patch: Partial<Settings>) => void send({ action: "settings", app, ...now, ...patch });
  const rows: { key: keyof Settings; label: string; says: string; off?: boolean }[] = [
    { key: "tests", label: "Run automatic tests", says: now.tests ? "Unit and browser tests run for every release." : "None run." },
    { key: "holds", label: "Tests can stop a release", off: !now.tests, says: !now.tests ? "Needs automatic tests on." : now.holds ? (shortSet ? "A short set must pass first. The full set runs alongside." : "They must pass before a version goes live.") : "They run alongside. You get an alert if they fail." },
    { key: "live", label: "Check the live site after each release", says: now.live ? "A short check just after. It never stops a release." : "The live site isn't checked." },
  ];
  return (
    <div className="grid grid-cols-1 gap-3 text-sm" style={ink2}>
      {rows.map((r) => (
        <div key={r.key}>
          <button type="button" role="switch" aria-checked={now[r.key] && !r.off} disabled={busy || r.off} onClick={() => save({ [r.key]: !now[r.key] })} className="flex min-h-11 items-center gap-3 text-left font-medium disabled:opacity-50" style={{ color: "#fff" }}>
            <span aria-hidden className="relative h-6 w-10 shrink-0 rounded-full border" style={{ background: now[r.key] && !r.off ? "#3987e5" : "transparent", borderColor: now[r.key] && !r.off ? "#3987e5" : "rgba(255,255,255,0.45)" }}>
              <span className={`absolute top-[3px] size-4 rounded-full bg-white motion-safe:transition-[left] ${now[r.key] && !r.off ? "left-[19px]" : "left-[3px]"}`} />
            </span>
            {r.label}
          </button>
          <p className="pl-[52px]">{r.says}</p>
        </div>
      ))}
      <p className="text-xs" style={ink3}>From the next release. {changed}</p>
      {history.length > 1 ? <details className="text-xs" style={ink3}><summary className="cursor-pointer">Earlier changes to these switches</summary><ul className="mt-1.5 grid gap-1">{history.slice(1).map((h, i) => <li key={i}>{h}</li>)}</ul></details> : null}
      {error}
    </div>
  );
}

/** The key that lets the portal switch an app's version. Only ever sent, never shown. */
export function KeyForm({ app, appName, last4 }: { app: string; appName: string; last4?: string }) {
  const { busy, send, note: error } = useSend();
  const [key, setKey] = useState("");
  return (
    <div className="text-sm" style={ink2}>
      <p>{last4 ? "To replace it:" : "It gives this app a one-click Roll back button."}</p>
      <ol className="mt-1.5 list-decimal space-y-1 pl-5">
        <li>Sign in to the Vercel account that owns {appName}, and open <a href="https://vercel.com/account/settings/tokens" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" style={{ color: "#fff" }}>Vercel tokens</a>.</li>
        <li>Name it “{appName} rollback”, as its scope choose that account and then only this app’s project, set it to run out in a year, and press Create.</li>
        <li>Paste it here. It is checked, then stored encrypted.</li>
      </ol>
      <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send({ action: "key", app, key }, () => setKey("")); }}>
        <input type="password" autoComplete="off" aria-label={`Hosting key for ${appName}`} value={key} onChange={(e) => setKey(e.target.value)} className={`${field} max-w-xs`} style={fieldStyle} />
        <button type="submit" className={btn} style={outline} disabled={busy || key.length < 20}>{busy ? "Checking…" : "Check and save"}</button>
        {error}
      </form>
    </div>
  );
}
