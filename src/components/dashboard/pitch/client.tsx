"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Check, Copy, Loader2 } from "lucide-react";
import { ANSWERS, COMPANY, ROOM_STATUS, type AnswerKey, type Change, type Company, type CompanyKey, type Pack } from "@/lib/pitch/schema";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";

/* Every save names the version it was based on, so two open tabs can't overwrite each other. */

function useChange() {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const busy = sending || refreshing;
  async function send(change: Change, done = "Saved.") {
    setSending(true);
    setMsg(null);
    try {
      const res = await fetch("/api/dashboard/pitch", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(change) });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      setMsg(json.ok ? { ok: true, text: done } : { ok: false, text: json.error ?? "That didn't save. Try again." });
      if (json.ok) startRefresh(() => router.refresh());
    } catch {
      setMsg({ ok: false, text: "Network error. Nothing was saved." });
    } finally {
      setSending(false);
    }
  }
  const note = (
    <span role={msg && !msg.ok ? "alert" : "status"} className="text-sm" style={{ color: msg && !msg.ok ? "#ff9a8a" : "var(--d-ink-2)" }}>
      {busy ? <Loader2 className="inline size-4 animate-spin" aria-label="Saving" /> : msg?.text}
    </span>
  );
  return { busy, send, note };
}

const label = "mb-1 block text-sm font-medium";

/** What only the founder can decide for one app. */
export function AnswersForm({ id, version, answers }: { id: string; version: number; answers: Pack["answers"] }) {
  const { busy, send, note } = useChange();
  const [v, setV] = useState(answers);
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void send({ action: "answers", id, version, answers: v }, "Saved. The deck and every file now use this."); }}>
      <div className="grid gap-4 md:grid-cols-3">
        {(Object.keys(ANSWERS) as AnswerKey[]).map((k) => (
          <label key={k} className="block">
            <span className={label}>{ANSWERS[k].label}</span>
            <input className={field} style={fieldStyle} value={v[k]} maxLength={ANSWERS[k].max} placeholder={ANSWERS[k].hint} onChange={(e) => setV({ ...v, [k]: e.target.value })} />
          </label>
        ))}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className={btn} style={solid} disabled={busy}>Save</button>
        {note}
      </div>
    </form>
  );
}

/** What every deck shares: the founder and the company. */
export function CompanyForm({ company }: { company: Company & { version: number } }) {
  const { busy, send, note } = useChange();
  const { version, ...saved } = company;
  const [v, setV] = useState<Company>(saved);
  return (
    <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void send({ action: "company", version, company: v }, "Saved. Every deck now uses this."); }}>
      <div className="grid gap-4 md:grid-cols-2">
        {(Object.keys(COMPANY) as CompanyKey[]).map((k) => {
          const f = COMPANY[k];
          const props = { className: field, style: fieldStyle, value: v[k], maxLength: f.max, placeholder: f.hint, onChange: (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value }) };
          return (
            <label key={k} className="block">
              <span className={label}>{f.label}</span>
              {f.long ? <textarea rows={4} {...props} /> : <input {...props} />}
            </label>
          );
        })}
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button className={btn} style={solid} disabled={busy}>Save</button>
        {note}
      </div>
    </form>
  );
}

export function ReadyButton({ id, version, ready }: { id: string; version: number; ready: boolean }) {
  const { busy, send, note } = useChange();
  return (
    <span className="flex flex-wrap items-center gap-3">
      <button type="button" className={btn} style={outline} disabled={busy} onClick={() => void send({ action: "ready", id, version, ready: !ready }, ready ? "Back to draft." : "Marked ready. The slides no longer say Draft.")}>
        {ready ? "Back to draft" : "Mark as ready to share"}
      </button>
      {note}
    </span>
  );
}

const DOT = { ready: "#0ca30c", draft: "#fab219", missing: "#e66767" } as const;

/** The data-room checklist, grouped, with the status of each document. */
export function Room({ id, version, items }: { id: string; version: number; items: Pack["room"] }) {
  const { busy, send, note } = useChange();
  const groups = [...new Set(items.map((i) => i.group))];
  return (
    <div className="grid gap-6">
      {groups.map((g) => (
        <div key={g}>
          <h3 className="mb-2 text-sm font-semibold">{g}</h3>
          <ul className="divide-y" style={{ borderColor: "var(--d-line)" }}>
            {items.filter((i) => i.group === g).map((i) => (
              <li key={i.id} className="flex flex-col gap-2 py-3 sm:flex-row sm:items-center sm:justify-between" style={{ borderColor: "var(--d-line)" }}>
                <div className="min-w-0">
                  <p className="text-sm font-medium">{i.title}</p>
                  <p className="text-[13px]" style={soft}>{i.why}</p>
                </div>
                <label className="flex shrink-0 items-center gap-2 text-sm">
                  <span aria-hidden className="size-2.5 rounded-full" style={{ background: DOT[i.status] }} />
                  <span className="sr-only">{`Status of ${i.title}`}</span>
                  <select className="min-h-10 rounded-xl border px-2 text-sm" style={fieldStyle} value={i.status} disabled={busy} onChange={(e) => void send({ action: "room", id, version, item: i.id, status: e.target.value as keyof typeof ROOM_STATUS })}>
                    {Object.entries(ROOM_STATUS).map(([k, name]) => (
                      <option key={k} value={k}>{name}</option>
                    ))}
                  </select>
                </label>
              </li>
            ))}
          </ul>
        </div>
      ))}
      {note}
    </div>
  );
}

export function CopyButton({ text }: { text: string }) {
  const [done, setDone] = useState(false);
  return (
    <button type="button" className={btn} style={outline} onClick={() => void navigator.clipboard.writeText(text).then(() => { setDone(true); setTimeout(() => setDone(false), 2000); }, () => {})}>
      {done ? <Check className="size-4" /> : <Copy className="size-4" />} {done ? "Copied" : "Copy text"}
    </button>
  );
}
