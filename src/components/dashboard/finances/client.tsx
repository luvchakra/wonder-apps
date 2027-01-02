"use client";

import { useState, useTransition, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { toBase64, toImage } from "@/components/dashboard/files";
import { btn, field, fieldStyle, outline, soft, solid } from "@/components/dashboard/plans/client";
import { APPS, BILL_TYPES, CATEGORIES, CREDIT, CURRENCIES, entryData, GST, MAX_BILL, METHODS, number, PAID_BY, REPEATS, type Bill, type Change, type Entry, type EntryData } from "@/lib/finances/schema";
import { parseAmount } from "@/lib/finances/sums";

type Reply = { ok?: boolean; error?: string; no?: number; version?: number; next?: string };
async function post(body: Change): Promise<Reply> {
  try {
    const res = await fetch("/api/dashboard/finances", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
    const a = (await res.json().catch(() => ({}))) as Reply;
    return a.ok ? a : { error: a.error ?? "That didn't save. Try again." };
  } catch {
    return { error: "Network error. Nothing was saved." };
  }
}
type Msg = { ok: boolean; text: string } | null;
const Note = ({ busy, msg }: { busy: boolean; msg: Msg }) => (
  <span role={msg && !msg.ok ? "alert" : "status"} className="text-sm" style={{ color: msg && !msg.ok ? "#ff9a8a" : "var(--d-ink-2)" }}>
    {busy ? <Loader2 className="inline size-4 animate-spin" aria-label="Working" /> : msg?.text}
  </span>
);
const options = (o: Record<string, string>) => Object.entries(o).map(([k, v]) => <option key={k} value={k}>{v}</option>);
const Labelled = ({ label, wide, children }: { label: string; wide?: boolean; children: ReactNode }) => <label className={`grid content-start gap-1 text-xs ${wide ? "sm:col-span-2" : ""}`} style={soft}>{label}{children}</label>;
const ACCEPT = BILL_TYPES.join(",");

const MONEY = ["amount", "inr", "taxable", "cgst", "sgst", "igst", "tds"] as const;
type Money = (typeof MONEY)[number];
const typed = (minor: number | null) => (minor ? (minor / 100).toFixed(2).replace(/\.00$/, "") : "");

/** A bill ready to send; a large photo is made smaller. Words when it can't be used. */
async function ready(f: File): Promise<{ name: string; type: (typeof BILL_TYPES)[number]; data: string } | string> {
  const type = BILL_TYPES.find((t) => t === f.type);
  if (type && f.size <= MAX_BILL) return { name: f.name.slice(-160) || "bill", type, data: await toBase64(f) };
  if (type === "application/pdf") return `${f.name} is larger than 3 MB. Make the PDF smaller and add it again.`;
  const image = await toImage(f);
  return image ? { ...image, type: image.type as (typeof BILL_TYPES)[number] } : `${f.name} isn't a PDF or a picture.`;
}

export function EntryForm({ start, saved, fixed = false, bills, parties, today, app }: { start: EntryData; saved?: { id: string; no: number; version: number }; fixed?: boolean; bills: Bill[]; parties: string[]; today: string; app?: string }) {
  const router = useRouter();
  // The id is chosen once, so pressing Save again after a lost answer can't add the entry twice.
  const [id] = useState(() => saved?.id ?? crypto.randomUUID());
  // What the form was filled from, not what the page shows after a refresh: a change made elsewhere is refused, not overwritten.
  const [version, setVersion] = useState(saved?.version ?? 0);
  const [v, setV] = useState(start);
  const [amounts, setAmounts] = useState(() => Object.fromEntries(MONEY.map((k) => [k, typed(start[k])])) as Record<Money, string>);
  const [files, setFiles] = useState<File[]>([]);
  const [paying, setPaying] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [msg, setMsg] = useState<Msg>(null);
  const busy = working || refreshing;
  const set = (p: Partial<EntryData>) => { setV((o) => ({ ...o, ...p })); setMsg(null); };
  const out = v.dir === "out";
  const taxed = v.gst === "charged" || v.gst === "reverse";
  const planned = v.state === "planned" && !paying;

  function build(state: EntryData["state"]): EntryData | string {
    const m = {} as Record<Money, number | null>;
    for (const k of MONEY) {
      const t = amounts[k].trim();
      const n = t ? parseAmount(t) : null;
      if (t && n === null) return `"${t}" isn't an amount.`;
      m[k] = n;
    }
    const tax = (k: Money) => (taxed ? m[k] ?? 0 : 0);
    const d = entryData.safeParse({ ...v, state, amount: m.amount ?? 0, inr: v.currency === "INR" ? null : m.inr, taxable: tax("taxable"), cgst: tax("cgst"), sgst: tax("sgst"), igst: tax("igst"), tds: m.tds ?? 0, gstin: v.gstin.trim().toUpperCase() });
    return d.success ? d.data : d.error.issues[0].message;
  }

  async function save(state: EntryData["state"]) {
    const data = build(state);
    if (typeof data === "string") return setMsg({ ok: false, text: data });
    setWorking(true);
    setMsg(null);
    // The files are checked first, so a wrong one is known before anything is saved.
    const chosen = await Promise.all(files.map(ready));
    const bad = chosen.filter((c) => typeof c === "string");
    if (bad.length) { setWorking(false); return setMsg({ ok: false, text: bad.join(" ") }); }
    const r = await post({ action: "save", id, version, data });
    const wrong = r.error ? [] : await send(chosen);
    setWorking(false);
    if (r.error) return setMsg({ ok: false, text: r.error });
    setVersion(r.version!);
    setV(data);
    setPaying(false);
    setCancelling(false);
    setMsg(wrong.length ? { ok: false, text: `${number(r.no!)} is saved, but not every bill. Add them again. ${wrong[0]}` } : { ok: true, text: r.next ? "Saved. The next one is planned." : "Saved." });
    startRefresh(() => {
      if (!saved && !wrong.length) router.replace(`/dashboard/finances/${r.no}${app ? `?app=${app}` : ""}`);
      else router.refresh();
    });
  }
  /** Adds files to the saved entry; answers with what went wrong. */
  async function send(chosen: Awaited<ReturnType<typeof ready>>[]): Promise<string[]> {
    const wrong: string[] = [];
    for (const file of chosen) {
      const a = typeof file === "string" ? { error: file } : await post({ action: "file", entry: id, file });
      if (a.error) wrong.push(a.error);
    }
    setFiles([]);
    return wrong;
  }
  async function addOnly() {
    setWorking(true);
    const wrong = await send(await Promise.all(files.map(ready)));
    setWorking(false);
    setMsg(wrong.length ? { ok: false, text: wrong.join(" ") } : { ok: true, text: "Saved." });
    startRefresh(() => router.refresh());
  }
  async function hide(b: Bill) {
    setWorking(true);
    const r = await post({ action: "hide", id: b.id });
    setWorking(false);
    if (r.error) return setMsg({ ok: false, text: r.error });
    startRefresh(() => router.refresh());
  }

  const money = (k: Money, label: string) => (
    <Labelled label={label}><input inputMode="decimal" autoComplete="off" value={amounts[k]} onChange={(e) => { setAmounts((o) => ({ ...o, [k]: e.target.value })); setMsg(null); }} className={field} style={fieldStyle} /></Labelled>
  );
  const words = (k: "title" | "party" | "billNo" | "gstin" | "sac" | "ref", label: string, max: number, more: { list?: string; placeholder?: string; wide?: boolean } = {}) => (
    <Labelled label={label} wide={more.wide}><input value={v[k]} maxLength={max} list={more.list} placeholder={more.placeholder} onChange={(e) => set({ [k]: e.target.value })} className={field} style={fieldStyle} /></Labelled>
  );
  const pick = (k: "app" | "category" | "currency" | "repeat" | "gst" | "credit" | "paidBy" | "method", label: string, o: Record<string, string>) => (
    <Labelled label={label}><select aria-label={label} value={v[k]} onChange={(e) => set({ [k]: e.target.value } as Partial<EntryData>)} className={field} style={fieldStyle}>{options(o)}</select></Labelled>
  );
  const group = "grid grid-cols-1 gap-3 sm:grid-cols-2";
  const categories = Object.fromEntries(Object.entries(CATEGORIES).filter(([k]) => (["sales", "refund", "capital"].includes(k) ? !out : out || k === "other")));
  /** 18% worked out from the whole bill, to compare with the bill. */
  function work(kind: "igst" | "both") {
    const a = parseAmount(amounts.amount);
    if (!a) return setMsg({ ok: false, text: "Enter the amount first." });
    const taxable = v.gst === "reverse" ? a : Math.round(a / 1.18);
    const tax = v.gst === "reverse" ? Math.round(a * 0.18) : a - taxable;
    const half = Math.round(tax / 2);
    setAmounts((o) => ({ ...o, taxable: typed(taxable), igst: kind === "igst" ? typed(tax) : "", cgst: kind === "both" ? typed(half) : "", sgst: kind === "both" ? typed(half) : "" }));
  }

  return (
    <form className="grid gap-5" onSubmit={(e) => { e.preventDefault(); void save(paying ? "paid" : v.state); }}>
      <fieldset disabled={busy || fixed} className="grid gap-5">
        <div className={group}>
          {words("title", "What for", 200, { placeholder: out ? "Domain renewal, one year" : "Course sales, December" })}
          {words("party", out ? "Paid to" : "Received from", 200, { list: "parties" })}
          <datalist id="parties">{parties.map((p) => <option key={p} value={p} />)}</datalist>
          {pick("app", "App", Object.fromEntries(APPS.map((a) => [a.id, a.name])))}
          {pick("category", "Kind", categories)}
          <div className="grid grid-cols-[1fr_6rem] gap-2">{money("amount", planned ? "Expected amount, tax included" : "Amount, tax included")}{pick("currency", "Currency", Object.fromEntries(CURRENCIES.map((c) => [c, c])))}</div>
          {v.currency === "INR" ? null : money("inr", planned ? "Expected in rupees, if you know it" : "In rupees, from the bank or card statement")}
          <Labelled label={planned ? "Expected on" : out ? "Paid on" : "Received on"}><input type="date" required value={v.date} max={planned ? undefined : today} onChange={(e) => set({ date: e.target.value, anchor: 0 })} className={field} style={fieldStyle} /></Labelled>
          {pick("repeat", "Repeats", REPEATS)}
        </div>
        <details open={!planned} className="fold border-t" style={{ borderColor: "var(--d-line)" }}>
          <summary className="text-sm font-medium" style={{ color: "#fff" }}>Bill and GST</summary>
          <div className={`${group} pb-2 pt-1`}>
            {words("billNo", "Bill or receipt number", 80)}
            <Labelled label="Date on the bill"><input type="date" value={v.billDate} onChange={(e) => set({ billDate: e.target.value })} className={field} style={fieldStyle} /></Labelled>
            {pick("gst", "GST", out ? GST : Object.fromEntries(Object.entries(GST).filter(([k]) => k !== "reverse")))}
            {taxed ? pick("credit", "Claim this GST back?", CREDIT) : null}
            {taxed ? (
              <>
                {words("gstin", out ? "Supplier's GSTIN" : "Customer's GSTIN", 15)}
                {words("sac", "SAC or HSN code", 10)}
                <div className="flex flex-wrap items-center gap-2 text-xs sm:col-span-2" style={soft}>
                  Work out 18%, then compare with the bill:
                  <button type="button" className={btn} style={outline} onClick={() => work("igst")}>IGST</button>
                  <button type="button" className={btn} style={outline} onClick={() => work("both")}>CGST and SGST</button>
                </div>
                {money("taxable", "Before tax")}{money("igst", "IGST")}{money("cgst", "CGST")}{money("sgst", "SGST")}
              </>
            ) : null}
            {money("tds", "TDS held back, if any")}
          </div>
        </details>
        <details open={!planned} className="fold border-t" style={{ borderColor: "var(--d-line)" }}>
          <summary className="text-sm font-medium" style={{ color: "#fff" }}>Payment and note</summary>
          <div className={`${group} pb-2 pt-1`}>
            {pick("paidBy", out ? "Paid from" : "Received in", PAID_BY)}
            {pick("method", "How", METHODS)}
            {words("ref", "Payment reference", 120, { placeholder: "UPI or bank reference, or the card's last 4 digits" })}
            <Labelled label="Note" wide><textarea rows={2} maxLength={1000} value={v.note} onChange={(e) => set({ note: e.target.value })} className={field} style={fieldStyle} /></Labelled>
          </div>
        </details>
      </fieldset>
      <div className="grid gap-2 border-t pt-4 text-sm" style={{ borderColor: "var(--d-line)" }}>
        <p className="font-medium" style={{ color: "#fff" }}>Bills</p>
        {bills.map((b) => (
          <p key={b.id} className="flex flex-wrap items-center gap-x-4 break-all">
            <a href={`/api/dashboard/finances/file/${b.id}`} target="_blank" rel="noreferrer" className="inline-flex min-h-10 items-center underline underline-offset-4" style={{ color: "#fff" }}>{b.name}</a>
            {fixed ? null : <button type="button" disabled={busy} onClick={() => void hide(b)} className="min-h-10 text-xs underline underline-offset-4" style={soft}>Remove</button>}
          </p>
        ))}
        <input key={files.length ? "chosen" : "empty"} aria-label="Add bills: PDF or picture" type="file" multiple accept={`${ACCEPT},image/*`} disabled={busy} onChange={(e) => setFiles([...(e.target.files ?? [])])} className="text-sm file:mr-3 file:min-h-10 file:rounded-full file:border-0 file:bg-white/10 file:px-4 file:text-white" style={soft} />
        {files.length ? <p className="break-words text-xs" style={soft}>Will be added: {files.map((f) => f.name).join(", ")}</p> : null}
      </div>
      {cancelling ? (
        <Labelled label="Why is it cancelled? It stays in the books with this reason."><input value={v.reason} maxLength={300} onChange={(e) => set({ reason: e.target.value })} className={field} style={fieldStyle} /></Labelled>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        {fixed ? (
          files.length ? <button type="button" className={btn} style={solid} disabled={busy} onClick={() => void addOnly()}>Add bills</button> : null
        ) : cancelling ? (
          <>
            <button type="button" className={btn} style={solid} disabled={busy} onClick={() => void save("cancelled")}>Cancel this entry</button>
            <button type="button" className={btn} style={outline} disabled={busy} onClick={() => { setCancelling(false); set({ reason: "" }); }}>Keep it</button>
          </>
        ) : (
          <>
            <button type="submit" className={btn} style={solid} disabled={busy}>{paying ? "Save as done" : "Save"}</button>
            {saved && v.state === "planned" && !paying ? <button type="button" className={btn} style={outline} disabled={busy} onClick={() => { setPaying(true); set({ date: v.date > today ? today : v.date }); }}>Mark as done</button> : null}
            {saved ? <button type="button" className={btn} style={outline} disabled={busy} onClick={() => setCancelling(true)}>Cancel it</button> : null}
          </>
        )}
        {paying && v.repeat && !msg ? <span className="text-xs" style={soft}>Check the date and amount. The next one will be planned for you.</span> : null}
        <Note busy={busy} msg={msg} />
      </div>
    </form>
  );
}

/** Everything is put together in the browser, so a year of bills costs the server one small read each. */
export function Download({ entries, bills, year, today }: { entries: Entry[]; bills: Bill[]; year: number; today: string }) {
  const [step, setStep] = useState("");
  const [msg, setMsg] = useState<Msg>(null);
  async function make(withBills: boolean) {
    setMsg(null);
    setStep("Reading the changes");
    try {
      const res = await fetch("/api/dashboard/finances");
      if (!res.ok) throw new Error("The changes couldn't be read. Try again.");
      const history = await res.json();
      const [{ sheets, workbook, fileOf }, { zipSync }, { inYear, taxDay }] = await Promise.all([import("@/lib/finances/workbook"), import("fflate"), import("@/lib/finances/sums")]);
      const name = `WonderApps accounts ${year}-${String((year + 1) % 100).padStart(2, "0")}`;
      const book = workbook(sheets(entries, bills, history, year, today));
      let blob = new Blob([new Uint8Array(book)], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
      if (withBills) {
        const all: Record<string, [Uint8Array, { level: 0 }]> = { [`${name}.xlsx`]: [book, { level: 0 }] };
        const wanted = entries.filter((e) => inYear(e.date, year) || inYear(taxDay(e), year)).flatMap((e) => bills.filter((b) => b.entry === e.id).map((b, i) => ({ id: b.id, as: fileOf(e, b, i) })));
        for (const [i, w] of wanted.entries()) {
          setStep(`Bill ${i + 1} of ${wanted.length}`);
          const r = await fetch(`/api/dashboard/finances/file/${w.id}`);
          if (!r.ok) throw new Error(`The bill ${w.as} couldn't be read, so no file was made. Try again.`);
          all[`Bills/${w.as}`] = [new Uint8Array(await r.arrayBuffer()), { level: 0 }];
        }
        blob = new Blob([new Uint8Array(zipSync(all))], { type: "application/zip" });
      }
      const a = Object.assign(document.createElement("a"), { href: URL.createObjectURL(blob), download: `${name}.${withBills ? "zip" : "xlsx"}` });
      a.click();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      setMsg({ ok: true, text: "Downloaded." });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof Error ? e.message : "That didn't work. Try again." });
    } finally {
      setStep("");
    }
  }
  return (
    <div className="flex flex-wrap items-center gap-3">
      <button type="button" className={btn} style={solid} disabled={!!step} onClick={() => void make(true)}>Excel file and bills</button>
      <button type="button" className={btn} style={outline} disabled={!!step} onClick={() => void make(false)}>Excel file only</button>
      {step ? <span role="status" className="inline-flex items-center gap-2 text-sm" style={{ color: "var(--d-ink-2)" }}><Loader2 className="size-4 animate-spin" aria-hidden />{step}</span> : <Note busy={false} msg={msg} />}
    </div>
  );
}

export function ClosePeriod({ lockedTo, label, today }: { lockedTo: string | null; label: string; today: string }) {
  const router = useRouter();
  const [day, setDay] = useState("");
  const [working, setWorking] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [msg, setMsg] = useState<Msg>(null);
  const busy = working || refreshing;
  async function send(to: string | null) {
    setWorking(true);
    const r = await post({ action: "close", day: to });
    setWorking(false);
    setMsg(r.error ? { ok: false, text: r.error } : { ok: true, text: "Saved." });
    if (!r.error) startRefresh(() => router.refresh());
  }
  return (
    <form className="grid gap-3" onSubmit={(e) => { e.preventDefault(); void send(day); }}>
      <p className="text-sm" style={{ color: "#fff" }}>{label}</p>
      <div className="flex flex-wrap items-center gap-3">
        <input type="date" aria-label="Close up to this day" required max={today} value={day} onChange={(e) => setDay(e.target.value)} className={`${field} max-w-44`} style={fieldStyle} />
        <button type="submit" className={btn} style={solid} disabled={busy || !day}>Close up to this day</button>
        {lockedTo ? <button type="button" className={btn} style={outline} disabled={busy} onClick={() => void send(null)}>Open everything again</button> : null}
        <Note busy={busy} msg={msg} />
      </div>
    </form>
  );
}
