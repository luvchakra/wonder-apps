"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline as outlined, soft, solid } from "@/components/dashboard/plans/client";
import { columnKey, outlineOf, suggestedOpen, type Outline, type SheetOutline } from "@/lib/connections/outline";
import { readSheets, SheetError, type Sheet } from "@/lib/connections/sheet";
import type { StoredSheet } from "@/lib/connections/store";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const ink2 = { color: "var(--d-ink-2)" };
const PREVIEW_ROWS = 8;

function useSend() {
  const router = useRouter();
  const [sending, setSending] = useState(false);
  const [refreshing, startRefresh] = useTransition();
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null);
  async function send(form: FormData, done: string): Promise<boolean> {
    setSending(true);
    setMsg(null);
    try {
      const res = await fetch("/api/dashboard/connections", { method: "POST", body: form });
      const json = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      setMsg(json.ok ? { ok: true, text: done } : { ok: false, text: json.error ?? "That didn't work. Try again." });
      if (json.ok) startRefresh(() => router.refresh());
      return !!json.ok;
    } catch {
      setMsg({ ok: false, text: "Network error. Try again." });
      return false;
    } finally {
      setSending(false);
    }
  }
  const busy = sending || refreshing;
  const note = (
    <span role={msg && !msg.ok ? "alert" : "status"} className="text-sm" style={msg && !msg.ok ? { color: "#ff9a8a" } : ink2}>
      {busy ? <Loader2 className="inline size-4 animate-spin" aria-label="Working" /> : msg?.text}
    </span>
  );
  return { busy, send, note, setMsg };
}

/** The file is opened here, in the browser. Nothing leaves this page until "Encrypt and upload". */
export function SheetUpload() {
  const { busy, send, note, setMsg } = useSend();
  const input = useRef<HTMLInputElement>(null);
  const [picked, setPicked] = useState<{ file: File; sheets: Sheet[] } | null>(null);
  const [open, setOpen] = useState<Set<string>>(new Set());

  async function pick(file: File | undefined) {
    setPicked(null);
    setMsg(null);
    if (!file) return;
    try {
      const sheets = await readSheets(new Uint8Array(await file.arrayBuffer()), file.name);
      setOpen(suggestedOpen(sheets));
      setPicked({ file, sheets });
    } catch (e) {
      setMsg({ ok: false, text: e instanceof SheetError ? e.message : "That file couldn't be read." });
    }
  }

  const toggle = (key: string) =>
    setOpen((old) => {
      const next = new Set(old);
      if (!next.delete(key)) next.add(key);
      return next;
    });

  return (
    <Card title="Choose your spreadsheet" hint="Excel (.xlsx) or .csv, up to 2 MB. It opens in your browser first; nothing is sent until you press the upload button.">
      <input
        ref={input}
        type="file"
        aria-label="Spreadsheet"
        accept=".xlsx,.csv"
        disabled={busy}
        onChange={(e) => void pick(e.target.files?.[0])}
        className={`${field} max-w-md file:mr-3 file:rounded-full file:border-0 file:bg-white file:px-3 file:py-1 file:text-sm file:font-medium file:text-black`}
        style={fieldStyle}
      />
      {picked ? (
        <form
          className="mt-5 grid grid-cols-1 gap-6"
          onSubmit={async (e) => {
            e.preventDefault();
            const form = new FormData();
            form.set("file", picked.file);
            form.set("open", JSON.stringify([...open]));
            if (await send(form, "Encrypted and stored.")) {
              setPicked(null);
              if (input.current) input.current.value = "";
            }
          }}
        >
          <p className="max-w-2xl text-sm" style={ink2}>
            Below is everything Claude will be able to read to design this page. Dots mean hidden. Only tick a column if it holds no passwords or keys.
          </p>
          <OutlineView outline={outlineOf(picked.sheets, open)} onToggle={(s, c) => toggle(columnKey(s, c))} />
          <div className="flex flex-wrap items-center gap-3">
            <button type="submit" className={btn} style={solid} disabled={busy}>Encrypt and upload</button>
            {note}
          </div>
        </form>
      ) : (
        <p className="mt-3 min-h-5">{note}</p>
      )}
    </Card>
  );
}

function OutlineView({ outline, onToggle }: { outline: Outline; onToggle?: (sheet: number, column: number) => void }) {
  return outline.sheets.map((s, si) => <SheetTable key={si} sheet={s} onToggle={onToggle && ((c) => onToggle(si, c))} />);
}

function SheetTable({ sheet, onToggle }: { sheet: SheetOutline; onToggle?: (column: number) => void }) {
  const more = sheet.sample.length - PREVIEW_ROWS;
  const [all, setAll] = useState(false);
  return (
    <section aria-label={sheet.name} className="min-w-0">
      <h4 className="text-sm font-medium" style={{ color: "#fff" }}>{sheet.name}</h4>
      <p className="mb-2 text-xs" style={soft}>
        {sheet.rowCount} {sheet.rowCount === 1 ? "row" : "rows"}{sheet.headingRow ? "" : ", no heading row found"}
      </p>
      <div className="overflow-x-auto">
        <table className="text-left text-sm" style={ink2}>
          <thead>
            <tr>
              {sheet.columns.map((c, i) => (
                <th key={i} scope="col" className="min-w-32 py-2 pr-4 align-bottom font-medium" style={{ color: "#fff" }}>
                  {c.heading || `Column ${c.letter}`}
                  {onToggle ? (
                    <label className="mt-1 flex min-h-6 items-center gap-2 text-xs font-normal" style={ink2}>
                      <input type="checkbox" className="size-4" checked={c.open} onChange={() => onToggle(i)} aria-label={`Readable: ${c.heading || `Column ${c.letter}`}`} /> Readable
                    </label>
                  ) : null}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {sheet.sample.slice(0, all ? undefined : PREVIEW_ROWS).map((r, i) => (
              <tr key={i} className="border-t align-top" style={{ borderColor: "var(--d-line)" }}>
                {r.map((v, j) => <td key={j} className="max-w-72 whitespace-pre-wrap break-words py-2 pr-4">{v}</td>)}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {more > 0 ? (
        <button type="button" className="mt-2 min-h-10 text-sm underline underline-offset-2" style={ink2} onClick={() => setAll(!all)}>
          {all ? "Show fewer rows" : `Show ${more} more ${more === 1 ? "row" : "rows"}`}
        </button>
      ) : null}
    </section>
  );
}

export function StoredSheets({ sheets }: { sheets: StoredSheet[] }) {
  const { busy, send, note } = useSend();
  return (
    <Card title="Stored sheets" hint="The files are encrypted. This is the readable part of each one.">
      <ul className="grid grid-cols-1 gap-6">
        {sheets.map((s) => (
          <li key={s.id} className="grid min-w-0 grid-cols-1 gap-4 border-t pt-4 first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)" }}>
            <div className="flex flex-wrap items-center justify-between gap-3">
              <p className="min-w-0 break-words text-sm" style={ink2}>
                <span className="font-medium" style={{ color: "#fff" }}>{s.name}</span> · {when(s.uploadedAt)} · {s.uploadedBy}
              </p>
              <button
                type="button"
                className={btn}
                style={outlined}
                disabled={busy}
                aria-label={`Remove ${s.name}`}
                onClick={() => {
                  if (!confirm(`Remove ${s.name}? The stored copy is wiped and can't be brought back.`)) return;
                  const form = new FormData();
                  form.set("action", "remove");
                  form.set("id", s.id);
                  void send(form, "Removed.");
                }}
              >
                Remove
              </button>
            </div>
            <OutlineView outline={s.outline} />
          </li>
        ))}
      </ul>
      <p className="mt-3 min-h-5">{note}</p>
    </Card>
  );
}
