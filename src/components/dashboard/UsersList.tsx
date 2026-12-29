"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { LAST_PAGE_ALL, PAGE_SIZE, SORTS, unnamed, type Show, type Sort, type User, type UsersPage } from "@/lib/dashboard/users-list";
import { RANGES, type RangeKey } from "@/lib/dashboard/types";
import { Empty } from "./parts";
import { btn, field, fieldStyle, outline } from "./plans/client";

type App = { slug: string; name: string; mark: string; href: string };
type Answer = { key: string; page?: UsersPage; error?: string };

const ink2 = { color: "var(--d-ink-2)" };
const ink3 = { color: "var(--d-ink-3)" };
const zone = { timeZone: "Asia/Kolkata" } as const;
const date = (iso: string | null) => (iso ? new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", ...zone }) : "Not known");
const moment = (iso: string | null) => (iso ? `${date(iso)}, ${new Date(iso).toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", ...zone })} IST` : "Not known");
const shown = (v: string | number | boolean) => (typeof v === "boolean" ? (v ? "Yes" : "No") : typeof v === "number" ? v.toLocaleString("en-IN") : /^\d{4}-\d\d-\d\dT[\d:.]+(Z|[+-]\d\d:?\d\d)$/.test(v) ? moment(v) : v);
const COLUMNS = "sm:grid-cols-[minmax(0,2.4fr)_minmax(0,1fr)_minmax(0,1fr)_minmax(0,1fr)]";

function Row({ u, app, name }: { u: User; app?: App; name: string }) {
  const facts: [string, string][] = [
    ["App", name],
    ["Email", u.email ?? (u.name ? "Not known" : unnamed(u))],
    ["Joined", moment(u.joined)],
    ["Last seen", moment(u.seen)],
    ["Signs in with", u.signIn ?? "Not known"],
    // An app may hold this back, so an empty one is left out rather than called unknown.
    ...(u.source ? [["Came from", u.source] as [string, string]] : []),
    ["Plan", u.plan ?? "Not known"],
    ["Status", u.status ?? "Not known"],
    ...u.details.map((d): [string, string] => [d.label, shown(d.value)]),
    ["Account number", u.id],
  ];
  return (
    <li className="border-t" style={{ borderColor: "var(--d-line)" }}>
      <details>
        <summary className={`grid cursor-pointer list-none grid-cols-2 items-center gap-x-4 gap-y-1 rounded-lg px-2 py-3 text-sm hover:bg-white/5 ${COLUMNS}`}>
          <span className="col-span-2 flex min-w-0 items-center gap-3 sm:col-span-1">
            {app ? <Image src={app.mark} alt={app.name} title={app.name} width={22} height={22} unoptimized className="size-[22px] shrink-0 object-contain" /> : null}
            <span className="min-w-0">
              <span className="block truncate font-medium" style={u.name || u.email ? undefined : ink3}>{u.name ?? u.email ?? unnamed(u)}</span>
              {u.name && u.email ? <span className="block truncate text-xs" style={ink3}>{u.email}</span> : null}
            </span>
          </span>
          <span style={ink2}><span className="text-xs sm:hidden" style={ink3}>Joined </span>{date(u.joined)}</span>
          <span style={ink2}><span className="text-xs sm:hidden" style={ink3}>Seen </span>{date(u.seen)}</span>
          <span className="hidden truncate sm:block" style={ink2}>{[u.plan, u.status].filter(Boolean).join(", ") || "Not known"}</span>
        </summary>
        <dl className="mb-4 mt-1 grid grid-cols-1 gap-x-8 gap-y-2 rounded-xl p-4 text-sm sm:grid-cols-2 xl:grid-cols-3" style={{ background: "var(--d-card-2)" }}>
          {facts.map(([label, value], i) => (
            <div key={`${i}${label}`} className="min-w-0">
              <dt className="text-xs" style={ink3}>{label}</dt>
              <dd className="[overflow-wrap:anywhere]">{value}</dd>
            </div>
          ))}
        </dl>
      </details>
    </li>
  );
}

/** Everyone with an account, page by page. What is typed in the search stays out of the address, because it is often one. */
export function UsersList({ apps, only, start }: { apps: App[]; only: string | null; start: { show: Show; range: RangeKey } }) {
  const [{ show, range }, setWho] = useState(start);
  const [sort, setSort] = useState<Sort>("joined");
  const [page, setPage] = useState(1);
  const [typed, setTyped] = useState("");
  const [q, setQ] = useState("");
  const [tries, setTries] = useState(0);
  const [answer, setAnswer] = useState<Answer | null>(null);
  const key = JSON.stringify([only, show, range, sort, page, q, tries]);

  useEffect(() => {
    // Only a changed search goes back to the first page; opening the page must not undo a quick press on Next.
    if (typed.trim() === q) return;
    const t = setTimeout(() => { setQ(typed.trim()); setPage(1); }, 400);
    return () => clearTimeout(t);
  }, [typed, q]);

  useEffect(() => {
    const stop = new AbortController();
    (async () => {
      try {
        const res = await fetch("/api/dashboard/users", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ app: only, show, range, sort, page, q }), signal: stop.signal });
        const r = (await res.json().catch(() => null)) as ({ ok: boolean; error?: string } & UsersPage) | null;
        if (!stop.signal.aborted) setAnswer(r?.ok ? { key, page: r } : { key, error: r?.error ?? "The users couldn't be read just now." });
      } catch {
        if (!stop.signal.aborted) setAnswer({ key, error: "No answer from the server." });
      }
    })();
    return () => stop.abort();
  }, [key, only, show, range, sort, page, q]);

  const busy = answer?.key !== key;
  const data = answer?.page;
  const pages = data ? Math.max(1, Math.ceil(data.total / PAGE_SIZE)) : 1;
  const last = only ? pages : Math.min(pages, LAST_PAGE_ALL);
  const from = (page - 1) * PAGE_SIZE + 1;
  const app = (slug: string) => apps.find((a) => a.slug === slug);
  const unread = data?.apps.filter((a) => a.total === null) ?? [];

  return (
    <section aria-label="Users" aria-busy={busy} className="dash-card p-4 sm:p-6">
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <input type="search" aria-label="Search users" placeholder="Search by name, email or detail" maxLength={120} value={typed} onChange={(e) => setTyped(e.target.value)} className={`${field} sm:max-w-xs`} style={fieldStyle} />
        <select aria-label="Who" value={show === "new" ? range : show} onChange={(e) => { const v = e.target.value; setWho(v === "all" || v === "active" || v === "week" ? { show: v, range } : { show: "new", range: v as RangeKey }); setPage(1); }} className={`${field} !w-auto`} style={fieldStyle}>
          <option value="all">Everyone</option>
          {Object.entries(RANGES).map(([k, r]) => <option key={k} value={k}>Joined in the last {r.days} days</option>)}
          <option value="week">Seen in the last 7 days</option>
          <option value="active">Seen in the last 30 days</option>
        </select>
        <select aria-label="Order" value={sort} onChange={(e) => { setSort(e.target.value as Sort); setPage(1); }} className={`${field} !w-auto`} style={fieldStyle}>
          {Object.entries(SORTS).map(([k, label]) => <option key={k} value={k}>{label}</option>)}
        </select>
        <p role="status" className="text-sm sm:ml-auto" style={ink3}>{busy ? "Reading the apps…" : data && !(unread.length === data.apps.length) ? `${data.total.toLocaleString("en-IN")} ${data.total === 1 ? "user" : "users"}` : ""}</p>
      </div>
      {!only || only === "wonderworks" ? <p className="mb-4 text-xs" style={ink3}>WonderWorks lists only adults who agreed to its privacy notice, so it can show fewer than the Overview.</p> : null}
      {show === "all" ? null : <p className="mb-4 text-xs" style={ink3}>{show === "new" ? "Read just now, so it can be ahead of the Overview. For WonderArk and WonderID the Overview counts new businesses; this list has their people." : "By the last time each app saw them. The Overview counts only people who did something in the app, so it can be lower."}</p>}
      {!only && data ? (
        <ul aria-label="Users per app" className="mb-4 flex flex-wrap gap-x-5 gap-y-1.5 text-sm">
          {data.apps.map((a) => (
            <li key={a.app} style={ink2}><Link href={`${app(a.app)?.href ?? "#"}${show === "all" ? "" : `&show=${show}&range=${range}`}`} className="underline underline-offset-2">{app(a.app)?.name ?? a.app}</Link> <span style={ink3}>{a.total === null ? "—" : a.total.toLocaleString("en-IN")}</span></li>
          ))}
        </ul>
      ) : null}
      {answer?.error && !busy ? (
        <div className="flex flex-wrap items-center gap-3"><p role="alert" className="text-sm">{answer.error}</p><button type="button" className={btn} style={outline} onClick={() => setTries((n) => n + 1)}>Try again</button></div>
      ) : null}
      {data ? (
        <div className={busy ? "dash-refetch opacity-50" : "dash-refetch"}>
          {data.users.length ? (
            <>
              <div aria-hidden className={`hidden gap-x-4 px-2 pb-2 text-xs font-medium sm:grid ${COLUMNS}`} style={ink3}><span>User</span><span>Joined</span><span>Last seen</span><span>Plan and status</span></div>
              <ul aria-label="People">{data.users.map((u) => <Row key={`${u.app} ${u.id}`} u={u} app={only ? undefined : app(u.app)} name={app(u.app)?.name ?? u.app} />)}</ul>
            </>
          ) : unread.length < data.apps.length ? <Empty>{q || show !== "all" ? "Nobody matches that." : page > 1 ? "Nobody on this page." : "No users yet."}</Empty> : null}
          {unread.length ? (
            <ul className="mt-4 grid gap-1 text-sm" style={ink3}>{unread.map((a) => <li key={a.app}>{app(a.app)?.name ?? a.app}: {a.problem}</li>)}</ul>
          ) : null}
          {last > 1 || page > 1 ? (
            <nav aria-label="Pages" className="mt-5 flex flex-wrap items-center justify-between gap-3 text-sm">
              <button type="button" className={btn} style={outline} disabled={busy || page <= 1} onClick={() => setPage(page - 1)}>Previous</button>
              <span className="tabular-nums" style={ink2}>{data.users.length ? `${from} to ${from + data.users.length - 1} of ${data.total.toLocaleString("en-IN")}` : `Page ${page}`}</span>
              <button type="button" className={btn} style={outline} disabled={busy || page >= last} onClick={() => setPage(page + 1)}>Next</button>
            </nav>
          ) : null}
          {!only && page >= LAST_PAGE_ALL && pages > last ? <p className="mt-3 text-xs" style={ink3}>Open one app to go further.</p> : null}
        </div>
      ) : null}
    </section>
  );
}
