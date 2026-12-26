"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { AlertTriangle, Undo2 } from "lucide-react";
import { btn, field, fieldStyle, outline, solid } from "@/components/dashboard/plans/client";

/** Asks for the page again every 20 seconds while a change is moving and someone is looking. */
export function KeepFresh({ on }: { on: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!on) return;
    const t = setInterval(() => document.visibilityState === "visible" && router.refresh(), 20_000);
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

export type Target = { id: number; version: string; title: string; when: string; /** Changes to stored data made since that the older version may not understand. */ risky: string[] };

/** Puts an earlier version back: choose it (the last one is chosen already), then confirm. */
export function RollBack({ app, appName, now, targets }: { app: string; appName: string; now: string; targets: Target[] }) {
  const router = useRouter();
  const { busy, send, note: error } = useSend();
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(targets[0]?.id);
  const [why, setWhy] = useState("");
  const t = targets.find((x) => x.id === to) ?? targets[0];
  if (!t) return null;
  if (!open) return <button type="button" className={btn} style={outline} onClick={() => setOpen(true)}><Undo2 className="size-4" aria-hidden />Roll back to {t.version}</button>;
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
      <p>{t.id === targets[0].id ? "It takes a few seconds." : "It takes a few minutes, because a version this old has to be built again first."} The live site is then tested, and the tickets it undoes are opened again. Stored data is not changed.</p>
      {t.risky.length ? (
        <p className="flex gap-2"><AlertTriangle className="mt-0.5 size-4 shrink-0" style={{ color: "var(--d-warn)" }} aria-hidden /><span>{t.risky.join(" and ")} changed how data is stored in a way {t.version} may not understand. Going back could break the site further.</span></p>
      ) : null}
      <label className="grid gap-1.5">What went wrong (optional)
        <textarea rows={2} maxLength={2000} value={why} onChange={(e) => setWhy(e.target.value)} className={field} style={fieldStyle} />
      </label>
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" className={btn} style={solid} disabled={busy} onClick={() => void send({ action: "rollback", app, to: t.id, note: why }, (r) => r.id && router.push(`/dashboard/tickets/changes/${r.id}`))}>{busy ? "Starting…" : `Roll back to ${t.version}`}</button>
        <button type="button" className={btn} style={outline} disabled={busy} onClick={() => setOpen(false)}>Cancel</button>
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
    { key: "tests", label: "Run automatic tests", says: now.tests ? "On: unit and browser tests run for every release." : "Off: no unit or browser tests run for a release." },
    { key: "holds", label: "Tests can stop a release", off: !now.tests, says: !now.tests ? "Only matters when automatic tests run." : now.holds ? (shortSet ? "On: a new version goes live only after a short set of tests passes. The full set runs alongside." : "On: a new version goes live only after its tests pass.") : "Off: a new version goes live at once. The tests run alongside, and you get an alert if they fail." },
    { key: "live", label: "Check the live site after each release", says: now.live ? "On: a short check just after going live. It never stops a release." : "Off: the live site isn't checked." },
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
      <p className="text-xs" style={ink3}>Changes apply from the next release. {changed}</p>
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
    <details className="text-sm" style={ink2}>
      <summary className="cursor-pointer">{last4 ? `Rollback key saved (ends in ${last4}). Replace it` : "Set up one-click rollback"}</summary>
      <ol className="mt-2.5 list-decimal space-y-1 pl-5">
        <li>Sign in to the Vercel account that owns {appName}, and open <a href="https://vercel.com/account/settings/tokens" target="_blank" rel="noopener noreferrer" className="underline underline-offset-2" style={{ color: "#fff" }}>Vercel tokens</a>.</li>
        <li>Name it “{appName} rollback”, choose that account as its scope, set no expiration, and press Create.</li>
        <li>Paste it here. It is checked, then stored encrypted.</li>
      </ol>
      <form className="mt-3 flex flex-wrap items-center gap-2" onSubmit={(e) => { e.preventDefault(); void send({ action: "key", app, key }, () => setKey("")); }}>
        <input type="password" autoComplete="off" aria-label={`Hosting key for ${appName}`} value={key} onChange={(e) => setKey(e.target.value)} className={`${field} max-w-xs`} style={fieldStyle} />
        <button type="submit" className={btn} style={outline} disabled={busy || key.length < 20}>{busy ? "Checking…" : "Check and save"}</button>
        {error}
      </form>
    </details>
  );
}
