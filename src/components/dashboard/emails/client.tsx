"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { ExternalLink, Loader2 } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";
import { addresses, APP_NAMES, CATEGORIES, splitAddresses } from "@/lib/emails/kinds";
import type { EmailRow } from "@/lib/emails/store";

const ink2 = { color: "var(--d-ink-2)" };
const bad = { color: "#ff9a8a" };

export function Emails({ rows, since, timeZone, only }: { rows: EmailRow[]; since: string | null; timeZone: string; only?: string }) {
  const [app, setApp] = useState(only ?? "");
  const apps = Object.keys(APP_NAMES).filter((a) => rows.some((r) => r.app === a));
  const shown = rows.filter((r) => !app || r.app === app);
  return (
    <>
      {only ? null : <nav aria-label="App" className="flex gap-1.5 overflow-x-auto">
        {["", ...apps].map((a) => (
          <button key={a} type="button" aria-pressed={a === app} onClick={() => setApp(a)} className={`${btn} shrink-0`} style={a === app ? solid : outline}>
            {a ? APP_NAMES[a] : "All apps"}
          </button>
        ))}
      </nav>}
      {CATEGORIES.map(([id, name]) => {
        const list = shown.filter((r) => r.category === id);
        return list.length ? (
          <Card key={id} title={`${name} (${list.length})`}>
            <ul className="divide-y divide-[var(--d-line)]">
              {/* A saved address is a new version, which draws the box afresh. */}
              {list.map((r) => <Row key={`${r.kind}-${r.version}`} row={r} timeZone={timeZone} />)}
            </ul>
          </Card>
        ) : null;
      })}
      <p className="text-xs" style={soft}>
        {since ? `Emails are counted from ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(since))}.` : "Emails are counted from now on."} Emails from outside services aren&apos;t counted. An admin added to an app later must be added here too.
      </p>
    </>
  );
}

function counted(r: EmailRow, timeZone: string): string | null {
  if (r.category === "services" || (r.fixed && !r.sent)) return null;
  if (!r.sent) return "none counted yet";
  const last = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", hour: "numeric", minute: "2-digit", hour12: true, timeZone }).format(new Date(r.sent.last));
  return `${r.sent.week} in 7 days, ${r.sent.month} in 30, last ${last}`;
}

function Row({ row: r, timeZone }: { row: EmailRow; timeZone: string }) {
  const count = counted(r, timeZone);
  return (
    <li className="grid grid-cols-1 gap-3 py-4 first:pt-0 last:pb-0 lg:grid-cols-[1fr_minmax(0,26rem)] lg:gap-6">
      <div className="min-w-0">
        <p className="text-[15px] font-medium" style={{ color: "#fff" }}>
          {r.name} <span className="text-xs font-normal" style={soft}>{APP_NAMES[r.app] ?? r.app}</span>
        </p>
        <p className="mt-0.5 text-sm" style={ink2}>{r.about}</p>
        <p className="mt-1 text-xs" style={soft}>Subject: “{r.subject}”</p>
        <p className="mt-1 text-xs" style={ink2}>{r.often}{count ? ` · ${count}` : ""}</p>
      </div>
      {r.fixed || r.url ? <Fixed row={r} /> : <Address row={r} />}
    </li>
  );
}

function Fixed({ row: r }: { row: EmailRow }) {
  return (
    <div className="min-w-0 text-sm" style={ink2}>
      {r.to.length ? <p className="break-words" style={{ color: "#fff" }}>{r.to.join(", ")}</p> : null}
      {r.fixed ? <p>{r.fixed}</p> : null}
      {r.url ? (
        <a href={r.url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center gap-1.5 underline underline-offset-4">
          Change it there <ExternalLink className="size-3.5" aria-hidden />
        </a>
      ) : null}
    </div>
  );
}

function Address({ row: r }: { row: EmailRow }) {
  const router = useRouter();
  const before = r.to.join(", ");
  const [text, setText] = useState(before);
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [error, setError] = useState("");
  const parsed = addresses.safeParse(splitAddresses(text));
  const changed = !parsed.success || parsed.data.join(", ") !== before;
  const busy = working || refreshing;
  async function save() {
    if (!parsed.success) return setError(parsed.error.issues[0]?.message ?? "That isn't a valid email address.");
    setWorking(true);
    setError("");
    try {
      const res = await fetch("/api/dashboard/emails", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ kind: r.kind, to: parsed.data, version: r.version }) });
      const a = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (a.ok) startRefresh(() => router.refresh());
      else setError(a.error ?? "That didn't work. Try again.");
    } catch {
      setError("Network error. Try again.");
    } finally {
      setWorking(false);
    }
  }
  const empty = !splitAddresses(text).length;
  return (
    <form className="min-w-0" onSubmit={(e) => { e.preventDefault(); void save(); }}>
      <div className="flex gap-2">
        <input aria-label={`Address for ${r.name}, ${APP_NAMES[r.app] ?? r.app}`} value={text} onChange={(e) => { setText(e.target.value); setError(""); }} inputMode="email" autoCapitalize="none" autoComplete="off" spellCheck={false} placeholder="Off. Type an address" className={`${field} min-w-0`} style={fieldStyle} />
        {changed || busy ? (
          <button type="submit" disabled={busy} className={`${btn} shrink-0`} style={solid}>
            {busy ? <Loader2 className="size-4 animate-spin" aria-label="Saving" /> : empty ? "Switch off" : "Save"}
          </button>
        ) : null}
      </div>
      {error ? <p role="alert" className="mt-1.5 text-sm" style={bad}>{error}</p> : changed ? null : (
        <p role="status" className="mt-1.5 text-xs" style={soft}>{empty ? "Off: nobody gets this email." : r.version && r.kind !== "hub:promo-copy" ? "Saved here." : ""}</p>
      )}
    </form>
  );
}
