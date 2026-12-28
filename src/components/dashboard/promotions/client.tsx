"use client";

import { useEffect, useId, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";
import { render, usesOrg } from "@/lib/promotions/render";
import { APPS, brand as brandShape, DAILY_MAX, LOGO_MAX, parseRecipients, PER_PERSON, wording as wordingShape, type AppId, type Brand, type Change, type Wording } from "@/lib/promotions/schema";
import type { SendResult } from "@/lib/promotions/send";
import type { History, Mailbox, StoredBrand, StoredWording } from "@/lib/promotions/store";

type Props = { mailbox: Mailbox | null; brands: StoredBrand[]; emails: StoredWording[]; history: History; me: string; startApp?: AppId; /** Only that app: no choice of another. */ only?: boolean };
type Reply = Partial<SendResult> & { ok?: boolean; error?: string; id?: string; added?: number };
const VIEWS = ["Send", "Wording", "Branding", "Mailbox"] as const;
const ink2 = { color: "var(--d-ink-2)" };
const bad = { color: "#ff9a8a" };
const label = "mb-1.5 block text-sm font-medium";
const people = (n: number) => `${n} ${n === 1 ? "person" : "people"}`;

async function post(body: Change): Promise<Reply> {
  const res = await fetch("/api/dashboard/promotions", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  return (await res.json().catch(() => ({ error: "That didn't work. Try again." }))) as Reply;
}

function useAction() {
  const router = useRouter();
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function run(body: Change, done: string | ((r: Reply) => string)): Promise<Reply | null> {
    setWorking(true);
    setMsg(null);
    try {
      const r = await post(body);
      setMsg(r.ok ? { ok: true, text: typeof done === "string" ? done : done(r) } : { ok: false, text: r.error ?? "That didn't work. Try again." });
      if (r.ok) startRefresh(() => router.refresh());
      return r.ok ? r : null;
    } catch {
      setMsg({ ok: false, text: "Network error. Try again." });
      return null;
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

type Action = ReturnType<typeof useAction>;

function Field({ name, hint, children }: { name: string; hint?: string; children: (id: string) => ReactNode }) {
  const id = useId();
  return (
    <div>
      <label htmlFor={id} className={label}>{name}</label>
      {children(id)}
      {hint ? <p className="mt-1.5 text-xs" style={soft}>{hint}</p> : null}
    </div>
  );
}

function Preview({ wording, brand, org = "Your organisation" }: { wording: Wording; brand: Brand; org?: string }) {
  const m = render(wording, brand, org, brand.logo);
  return (
    <div className="overflow-hidden rounded-xl" style={{ background: "#fff" }}>
      <div className="border-b px-4 py-3 text-sm" style={{ color: "#1b2140", borderColor: "#dfe3f0" }}>
        <p className="font-semibold">{brand.name}</p>
        <p>{m.subject || "No subject"}</p>
      </div>
      <iframe title="How the email looks" sandbox="" srcDoc={m.html} className="block h-[620px] w-full" />
    </div>
  );
}

export function Promotions(p: Props) {
  const [view, setView] = useState<(typeof VIEWS)[number]>(p.mailbox ? "Send" : "Mailbox");
  const [app, setApp] = useState<AppId>(p.startApp ?? "wonderworks");
  // Kept here because a saved form is drawn afresh, and "Saved." must outlive that.
  const saving = useAction();
  const open = (v: (typeof VIEWS)[number]) => {
    saving.setMsg(null);
    setView(v);
  };
  const brand = p.brands.find((b) => b.app === app);
  const emails = p.emails.filter((e) => e.app === app && !e.archived);
  return (
    <>
      <nav aria-label="Promotions" className="flex gap-1.5 overflow-x-auto">
        {VIEWS.map((v) => (
          <button key={v} type="button" aria-current={v === view ? "page" : undefined} onClick={() => open(v)} className={`${btn} shrink-0`} style={v === view ? solid : outline}>{v}</button>
        ))}
      </nav>
      {view === "Mailbox" || p.only ? null : (
        <Field name="App">
          {(id) => (
            <select id={id} value={app} onChange={(e) => { saving.setMsg(null); setApp(e.target.value as AppId); }} className={`${field} max-w-xs`} style={fieldStyle}>
              {APPS.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
            </select>
          )}
        </Field>
      )}
      {view === "Mailbox" ? (
        <MailboxView mailbox={p.mailbox} history={p.history} emails={p.emails} />
      ) : !brand ? (
        <p role="alert" className="text-sm" style={bad}>This app&apos;s saved branding can&apos;t be read, so nothing can be sent for it. Ask Claude to repair it.</p>
      ) : view === "Branding" ? (
        <BrandForm key={`${app}-${brand.version}`} stored={brand} sample={emails[0]} action={saving} />
      ) : view === "Wording" ? (
        <WordingView key={app} app={app} brand={brand} emails={emails} action={saving} />
      ) : (
        <SendView key={app} brand={brand} emails={emails} mailbox={p.mailbox} history={p.history} me={p.me} goTo={open} />
      )}
    </>
  );
}

const OUTCOME: Record<NonNullable<Reply["outcome"]>, string> = {
  sent: "Sent",
  failed: "Not sent",
  unknown: "Not sure. The connection broke while sending. Check the mailbox's Sent folder; it counts as sent here",
  already: "Skipped: this email already went to them",
  enough: `Skipped: they have had ${PER_PERSON} emails from this app`,
  no_contact: "Skipped: on the “don't write again” list",
  limit: "Not sent: today's limit is reached",
  stopped: "Not sent",
};
/** These end the run: whatever went wrong would go wrong for the next person too. */
const STOPS = new Set<Reply["outcome"]>(["failed", "unknown", "limit", "stopped", undefined]);
const GAP_MS = 5_000;

function SendView({ brand, emails, mailbox, history, me, goTo }: { brand: StoredBrand; emails: StoredWording[]; mailbox: Mailbox | null; history: History; me: string; goTo: (v: "Wording" | "Branding" | "Mailbox") => void }) {
  const router = useRouter();
  const [id, setId] = useState(emails[0]?.id ?? "");
  const [list, setList] = useState("");
  const [confirming, setConfirming] = useState(false);
  const [running, setRunning] = useState(false);
  const [results, setResults] = useState<{ to: string; text: string; ok: boolean }[]>([]);
  const stop = useRef(false);
  const test = useAction();
  const email = emails.find((e) => e.id === id) ?? emails[0];

  // Leaving the page ends the run after the email in hand; the browser asks first.
  useEffect(() => {
    if (!running) return;
    const ask = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", ask);
    return () => {
      window.removeEventListener("beforeunload", ask);
      stop.current = true;
    };
  }, [running]);

  if (!email)
    return (
      <Card title={`No emails written for ${brand.name} yet`} hint="Write one first; you can check how it looks as you type.">
        <button type="button" className={btn} style={solid} onClick={() => goTo("Wording")}>Write an email</button>
      </Card>
    );

  const { people: to, bad: unread } = parseRecipients(list);
  // A line can name its own email; the others get the one chosen above.
  const mailFor = (r: { email?: string }) => (r.email ? emails.find((e) => e.id === r.email) : email);
  const unknown = to.filter((r) => !mailFor(r));
  const noOrg = to.filter((r) => !r.org && usesOrg(mailFor(r) ?? email));
  const mixed = to.some((r) => r.email);
  const shown = (to[0] && mailFor(to[0])) || email;
  const left = mailbox ? Math.max(0, mailbox.daily - history.last24h) : 0;
  const problem = !mailbox ? "Connect the mailbox first."
    : !brand.version ? `Check and save ${brand.name}'s branding first.`
    : brand.hold ? `${brand.name} is on hold, so only tests can be sent.`
    : unread.length ? `${unread.length === 1 ? "This line isn't" : "These lines aren't"} an email address: ${unread.slice(0, 3).join(" · ")}`
    : unknown.length ? `${brand.name} has no email called: ${[...new Set(unknown.map((r) => r.email))].slice(0, 3).join(" · ")}`
    : noOrg.length ? `This email names the organisation. Add it after a comma for: ${noOrg.slice(0, 3).map((r) => r.to).join(" · ")}`
    : to.length > left ? `You can send ${left} more in this 24 hours. Shorten the list, or change the limit under Mailbox.`
    : null;

  async function send() {
    setConfirming(false);
    setRunning(true);
    setResults([]);
    stop.current = false;
    // A phone that goes to sleep would pause the run.
    const awake = await navigator.wakeLock?.request("screen").catch(() => null);
    for (const [i, r] of to.entries()) {
      if (i) await new Promise((done) => setTimeout(done, GAP_MS));
      if (stop.current) break;
      const mail = mailFor(r) ?? email;
      const answer: Reply = await post({ action: "send", id: mail.id, version: mail.version, brandVersion: brand.version, to: r.to, org: r.org }).catch(() => ({ outcome: "unknown" as const }));
      const text = answer.outcome ? OUTCOME[answer.outcome] : "Not sent";
      setResults((x) => [...x, { to: r.to, ok: answer.outcome === "sent", text: answer.error ? `${text}. ${answer.error}` : answer.copy === false ? `${text}, but the copy for you didn't go out` : text }]);
      if (STOPS.has(answer.outcome)) break;
    }
    void awake?.release();
    setRunning(false);
    router.refresh();
  }

  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <div className="grid content-start gap-6">
        <Card title="1. Choose the email">
          <div className="grid gap-4">
            <Field name="Email">
              {(f) => (
                <select id={f} value={email.id} disabled={running} onChange={(e) => { setId(e.target.value); setConfirming(false); }} className={field} style={fieldStyle}>
                  {emails.map((e) => <option key={e.id} value={e.id}>{e.title}</option>)}
                </select>
              )}
            </Field>
            <div className="flex flex-wrap items-center gap-3">
              <button type="button" disabled={test.busy || running || !mailbox || !brand.version} className={btn} style={outline} onClick={() => test.run({ action: "test", id: email.id }, `Test sent to ${me}${mailbox?.copyTo && mailbox.copyTo.toLowerCase() !== me.toLowerCase() ? ` and ${mailbox.copyTo}` : ""}.`)}>Send me a test</button>
              {test.note}
            </div>
          </div>
        </Card>
        <Card title="2. Who gets it" hint="One per line: the address, then a comma and the organisation. To give someone another email than the one chosen above, end the line with | and that email's id. The list isn't stored; only a code that stops a second copy. India only for now: many other countries need a postal address in the email.">
          <div className="grid gap-4">
            <Field name="People">
              {(f) => <textarea id={f} rows={8} value={list} disabled={running} spellCheck={false} placeholder={"placements@college.example, Example College"} onChange={(e) => { setList(e.target.value); setConfirming(false); }} className={`${field} font-mono`} style={fieldStyle} />}
            </Field>
            {to.length || unread.length ? <p role="status" className="text-sm" style={problem ? bad : ink2}>{problem ?? `${people(to.length)} on the list${mixed ? `, ${new Set(to.map((r) => mailFor(r)?.id)).size} different emails` : ""}. ${left} can go out in this 24 hours.${mailbox?.copyTo ? ` A separate copy of each goes to ${mailbox.copyTo}.` : ""}`}</p>
              : problem ? <p className="text-sm" style={ink2}>{problem}</p> : null}
            {!mailbox ? <button type="button" className={`${btn} justify-self-start`} style={outline} onClick={() => goTo("Mailbox")}>Connect the mailbox</button>
              : !brand.version ? <button type="button" className={`${btn} justify-self-start`} style={outline} onClick={() => goTo("Branding")}>Open branding</button> : null}
            {confirming && !problem ? (
              <div className="rounded-xl border p-4" style={{ borderColor: "var(--d-line)" }}>
                <p className="text-sm">Send {mixed ? "each their own email" : `“${email.title}”`} from {brand.name} to {people(to.length)}? This can&apos;t be undone.</p>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button type="button" className={btn} style={solid} onClick={send}>Yes, send to {people(to.length)}</button>
                  <button type="button" className={btn} style={outline} onClick={() => setConfirming(false)}>Cancel</button>
                </div>
              </div>
            ) : running ? (
              <div className="flex flex-wrap items-center gap-3 text-sm" style={ink2}>
                <Loader2 className="size-4 animate-spin" aria-hidden /> Sending, one every few seconds. Keep this page open.
                <button type="button" className={btn} style={outline} onClick={() => { stop.current = true; }}>Stop</button>
              </div>
            ) : (
              <button type="button" disabled={!to.length || !!problem} className={`${btn} justify-self-start`} style={solid} onClick={() => setConfirming(true)}>Review and send</button>
            )}
            {results.length ? (
              <ul aria-label="Results" className="grid gap-1.5 text-sm" style={ink2}>
                {results.map((r) => <li key={r.to} className="break-words"><span style={{ color: "#fff" }}>{r.to}</span>: {r.text}</li>)}
                {!running && results.length < to.length ? <li>Stopped. {people(to.length - results.length)} not tried.</li> : null}
              </ul>
            ) : null}
          </div>
        </Card>
      </div>
      <Card title="How it looks" hint={to[0]?.org ? `As ${to[0].org} will see it.` : undefined}>
        <Preview wording={shown} brand={brand} org={to[0]?.org || undefined} />
      </Card>
    </div>
  );
}

function WordingView({ app, brand, emails, action }: { app: AppId; brand: StoredBrand; emails: StoredWording[]; action: Action }) {
  const [id, setId] = useState<string | null>(emails[0]?.id ?? null);
  const e = emails.find((x) => x.id === id);
  return (
    <>
      <div className="flex flex-wrap items-end gap-3">
        {emails.length ? (
          <div className="w-full max-w-md">
            <Field name="Email">
              {(f) => (
                <select id={f} value={e?.id ?? ""} onChange={(x) => { action.setMsg(null); setId(x.target.value || null); }} className={field} style={fieldStyle}>
                  {emails.map((x) => <option key={x.id} value={x.id}>{x.title}</option>)}
                  <option value="">New email</option>
                </select>
              )}
            </Field>
          </div>
        ) : null}
        {e ? <button type="button" className={btn} style={outline} onClick={() => { action.setMsg(null); setId(null); }}>New email</button> : null}
      </div>
      <WordingForm key={e ? `${e.id}-${e.version}` : "new"} app={app} brand={brand} stored={e} onSaved={setId} action={action} />
    </>
  );
}

function WordingForm({ app, brand, stored, onSaved, action: a }: { app: AppId; brand: StoredBrand; stored?: StoredWording; onSaved: (id: string | null) => void; action: Action }) {
  const [v, setV] = useState<Wording>(() => {
    if (stored) {
      const { app, title, subject, body, button, link, why, archived } = stored;
      return { app, title, subject, body, button, link, why, archived };
    }
    return { app, title: "", subject: "", body: "Hello,\n\n", button: `See ${brand.name}`, link: brand.site, why: "We found this address on your website.", archived: false };
  });
  const set = (k: keyof Wording) => (e: { target: { value: string } }) => setV({ ...v, [k]: e.target.value });
  const input = (name: string, k: keyof Wording, hint?: string) => (
    <Field name={name} hint={hint}>{(f) => <input id={f} value={String(v[k])} onChange={set(k)} className={field} style={fieldStyle} />}</Field>
  );
  async function save(w: Wording) {
    const ok = wordingShape.safeParse(w);
    if (!ok.success) return a.setMsg({ ok: false, text: ok.error.issues[0].message });
    const r = await a.run({ action: "wording", id: stored?.id ?? null, wording: ok.data, version: stored?.version ?? 0 }, w.archived ? "Put away." : "Saved.");
    if (r) onSaved(w.archived ? null : (r.id ?? null));
  }
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Card title={stored ? "Edit the email" : "New email"} hint="Saving never sends anything.">
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(v); }}>
          {input("Name", "title", stored ? `Only you see this. Its id for a mixed list: ${stored.id}` : "Only you see this.")}
          {input("Subject", "subject")}
          <Field name="Text" hint="A blank line starts a paragraph. Start a line with “- ” for a bullet, and put **two stars** around bold words. {org} becomes the reader's organisation.">
            {(f) => <textarea id={f} rows={16} value={v.body} onChange={set("body")} className={field} style={fieldStyle} />}
          </Field>
          <div className="grid gap-4 sm:grid-cols-2">
            {input("Button words", "button")}
            {input("Button link", "link")}
          </div>
          {input("Why they are getting it", "why", "Shown at the bottom, before the line about not hearing from you again.")}
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={a.busy} className={btn} style={solid}>Save</button>
            {stored ? <button type="button" disabled={a.busy} className={btn} style={outline} onClick={() => save({ ...v, archived: true })}>Put away</button> : null}
            {a.note}
          </div>
        </form>
      </Card>
      <Card title="How it looks"><Preview wording={v} brand={brand} /></Card>
    </div>
  );
}

/** Shrinks a chosen picture to what an email needs, so it opens quickly and fits the storage. */
async function shrinkLogo(file: File): Promise<string> {
  const img = await createImageBitmap(file);
  for (const width of [510, 340]) {
    const w = Math.min(width, img.width);
    const canvas = document.createElement("canvas");
    canvas.width = w;
    canvas.height = Math.max(1, Math.round((img.height * w) / img.width));
    canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
    const url = canvas.toDataURL("image/png");
    if (url.length <= LOGO_MAX) return url;
  }
  throw new Error("too large");
}

const SAMPLE: Wording = { app: "wonderapps", title: "Sample", subject: "A sample email", body: "Hello,\n\nThis is how an email looks with this branding.\n\n- **Sender name:** shown in the inbox.\n- **Logo and colour:** at the top and on the button.", button: "See more", link: "https://wonderapps.biz", why: "We found this address on your website.", archived: false };

function BrandForm({ stored, sample, action: a }: { stored: StoredBrand; sample?: StoredWording; action: Action }) {
  const [v, setV] = useState<Brand>(() => {
    const { name, site, color, logo, about, hold } = stored;
    return { name, site, color, logo, about, hold };
  });
  const text = (name: string, k: "name" | "site" | "about", hint?: string) => (
    <Field name={name} hint={hint}>{(f) => <input id={f} value={v[k]} onChange={(e) => setV({ ...v, [k]: e.target.value })} className={field} style={fieldStyle} />}</Field>
  );
  async function save() {
    const ok = brandShape.safeParse(v);
    if (!ok.success) return a.setMsg({ ok: false, text: ok.error.issues[0].message });
    await a.run({ action: "brand", app: stored.app, brand: ok.data, version: stored.version }, "Saved.");
  }
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Card title="Branding" hint={stored.version ? "Every email for this app takes this name, logo and colour." : "Not saved yet. Check these and save before the first email."}>
        <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void save(); }}>
          {text("Sender name", "name", "What people see in their inbox.")}
          {text("Website", "site")}
          <Field name="Logo" hint="PNG or JPEG, for a white background. It is made smaller for email.">
            {(f) => (
              <input
                id={f}
                type="file"
                accept="image/png,image/jpeg"
                className="block w-full text-sm"
                style={ink2}
                onChange={async (e) => {
                  const file = e.target.files?.[0];
                  if (!file) return;
                  try {
                    const logo = await shrinkLogo(file);
                    setV((x) => ({ ...x, logo }));
                    a.setMsg(null);
                  } catch {
                    a.setMsg({ ok: false, text: "That picture can't be used. Try a simpler PNG or JPEG." });
                  }
                }}
              />
            )}
          </Field>
          {v.logo ? <button type="button" className={`${btn} justify-self-start`} style={outline} onClick={() => setV({ ...v, logo: "" })}>Remove logo</button> : null}
          <Field name="Colour" hint="Used for the button. Its words turn black or white, whichever reads better.">
            {(f) => <input id={f} type="color" value={v.color} onChange={(e) => setV({ ...v, color: e.target.value })} className="h-11 w-20 cursor-pointer rounded-xl border bg-transparent p-1" style={{ borderColor: "var(--d-line)" }} />}
          </Field>
          {text("About line", "about", "One sentence at the bottom of each email.")}
          <label className="flex items-center gap-2.5 text-sm">
            <input type="checkbox" checked={v.hold} onChange={(e) => setV({ ...v, hold: e.target.checked })} className="size-4" />
            On hold: allow tests only
          </label>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={a.busy} className={btn} style={solid}>Save branding</button>
            {a.note}
          </div>
        </form>
      </Card>
      <Card title="How it looks"><Preview wording={sample ?? SAMPLE} brand={v} /></Card>
    </div>
  );
}

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Kolkata" });

function MailboxView({ mailbox, history, emails }: { mailbox: Mailbox | null; history: History; emails: StoredWording[] }) {
  const connect = useAction();
  const limit = useAction();
  const never = useAction();
  const [address, setAddress] = useState(mailbox?.address ?? "");
  const [password, setPassword] = useState("");
  const [daily, setDaily] = useState(String(mailbox?.daily ?? ""));
  const [copyTo, setCopyTo] = useState(mailbox?.copyTo ?? "");
  const [list, setList] = useState("");
  const version = mailbox?.version ?? 0;
  return (
    <div className="grid grid-cols-1 gap-6 xl:grid-cols-2">
      <Card title={mailbox ? "Mailbox connected" : "Connect the mailbox"} hint={mailbox ? `${mailbox.address} sends for every app.` : "One Gmail mailbox sends for every app."}>
        <form
          className="grid gap-4"
          onSubmit={async (e) => {
            e.preventDefault();
            if (await connect.run({ action: "mailbox", address, password, version }, "Google accepted it. The mailbox is connected.")) setPassword("");
          }}
        >
          <Field name="Gmail address">{(f) => <input id={f} type="email" autoComplete="off" value={address} onChange={(e) => setAddress(e.target.value)} className={field} style={fieldStyle} />}</Field>
          <Field name={mailbox ? "New app password" : "App password"} hint="Checked with Google before it is saved. Stored encrypted and never shown again.">
            {(f) => <input id={f} type="password" autoComplete="off" spellCheck={false} value={password} onChange={(e) => setPassword(e.target.value)} className={`${field} font-mono`} style={fieldStyle} />}
          </Field>
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" disabled={connect.busy || !address || !password} className={btn} style={solid}>{mailbox ? "Replace" : "Connect"}</button>
            {connect.note}
          </div>
        </form>
        <details className="mt-5 text-sm" style={ink2} open={!mailbox}>
          <summary className="cursor-pointer">Where to get the app password</summary>
          <ol className="mt-3 grid list-decimal gap-2 pl-5">
            <li>In Chrome, sign in to the promotional mailbox, not your own.</li>
            <li>Open <a className="underline" href="https://myaccount.google.com/signinoptions/twosv" target="_blank" rel="noreferrer">2-Step Verification</a> and turn it on.</li>
            <li>Open <a className="underline" href="https://myaccount.google.com/apppasswords" target="_blank" rel="noreferrer">App passwords</a>, type “WonderApps portal” and press Create.</li>
            <li>Copy the 16 letters Google shows, paste them above and press Connect.</li>
          </ol>
        </details>
      </Card>
      <div className="grid content-start gap-6">
        {mailbox ? (
          <Card title="Limit and copies" hint={`How many people can be written to in any 24 hours, all apps together. A new mailbox that sends too much gets blocked, so raise it slowly. ${history.last24h} sent in the last 24 hours.`}>
            <form className="grid gap-4" onSubmit={(e) => { e.preventDefault(); void limit.run({ action: "sending", daily: Number(daily), copyTo, version }, "Saved."); }}>
              <Field name="Daily limit">{(id) => <input id={id} type="number" min={1} max={DAILY_MAX} value={daily} onChange={(e) => setDaily(e.target.value)} className={`${field} max-w-28`} style={fieldStyle} />}</Field>
              <Field name="Send me a copy of every email" hint="The address for a separate copy, for review. Readers never see it. Leave empty for none.">
                {(id) => <input id={id} type="email" autoComplete="off" value={copyTo} onChange={(e) => setCopyTo(e.target.value)} className={field} style={fieldStyle} />}
              </Field>
              <div className="flex flex-wrap items-center gap-3">
                <button type="submit" disabled={limit.busy} className={btn} style={outline}>Save</button>
                {limit.note}
              </div>
            </form>
          </Card>
        ) : null}
        <Card title="Don't write again" hint={`Add anyone who said no, for any app. They are skipped from then on, and it can't be undone here. ${history.noContact} on the list, stored as codes and not as addresses.`}>
          <form
            className="grid gap-3"
            onSubmit={async (e) => {
              e.preventDefault();
              const { people: who, bad: unread } = parseRecipients(list);
              if (unread.length || !who.length) return never.setMsg({ ok: false, text: unread.length ? `Not an email address: ${unread[0]}` : "Add at least one address." });
              if (await never.run({ action: "no_contact", addresses: who.map((r) => r.to) }, (r) => `Added ${r.added ?? 0}${r.added === who.length ? "" : "; the rest were already there"}.`)) setList("");
            }}
          >
            <textarea aria-label="Addresses to never write to again" rows={3} value={list} spellCheck={false} placeholder="One address per line" onChange={(e) => setList(e.target.value)} className={`${field} font-mono`} style={fieldStyle} />
            <div className="flex flex-wrap items-center gap-3">
              <button type="submit" disabled={never.busy} className={btn} style={outline}>Add to the list</button>
              {never.note}
            </div>
          </form>
        </Card>
        <Card title="What went out">
          {history.days.length ? (
            <ul className="grid gap-2 text-sm" style={ink2}>
              {history.days.map((d) => (
                <li key={`${d.day}-${d.app}-${d.emailId}`}>
                  <span style={{ color: "#fff" }}>{day(d.day)}</span> · {APPS.find((x) => x.id === d.app)?.name ?? d.app} · {emails.find((e) => e.id === d.emailId)?.title ?? "An earlier email"}: {d.sent} sent
                  {d.failed ? `, ${d.failed} not sent` : ""}{d.unsure ? `, ${d.unsure} not sure` : ""}
                </li>
              ))}
            </ul>
          ) : <p className="text-sm" style={soft}>Nothing yet.</p>}
        </Card>
      </div>
    </div>
  );
}
