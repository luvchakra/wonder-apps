"use client";

import { useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Card } from "@/components/dashboard/parts";
import { btn, field, fieldStyle, outline as outlined, solid } from "@/components/dashboard/plans/client";
import type { Outline } from "@/lib/connections/outline";
import type { StoredSheet } from "@/lib/connections/store";

const when = (iso: string) => new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit", timeZone: "Asia/Kolkata" });
const ink2 = { color: "var(--d-ink-2)" };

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
  return { busy, send, note };
}

/** One step: choose the file and upload it as it is. The server encrypts it and makes the masked copy. */
export function SheetUpload() {
  const { busy, send, note } = useSend();
  const input = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  return (
    <Card title="Upload your spreadsheet" hint="Excel (.xlsx) or .csv, up to 2 MB, in any layout. The file is encrypted before it is stored. Claude studies a copy with passwords and keys hidden, except their last three characters, and updates the platforms from it. To correct something, upload the whole sheet again: entries are updated, not added twice, and anything you edited here stays.">
      <form
        className="flex flex-wrap items-center gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!file) return;
          const form = new FormData();
          form.set("file", file);
          if (await send(form, "Uploaded and encrypted. Claude updates the platforms from it next; there is nothing else to do here.")) {
            setFile(null);
            if (input.current) input.current.value = "";
          }
        }}
      >
        <input
          ref={input}
          type="file"
          aria-label="Spreadsheet"
          accept=".xlsx,.csv"
          disabled={busy}
          onChange={(e) => setFile(e.target.files?.[0] ?? null)}
          className={`${field} max-w-md file:mr-3 file:rounded-full file:border-0 file:bg-white file:px-3 file:py-1 file:text-sm file:font-medium file:text-black`}
          style={fieldStyle}
        />
        <button type="submit" className={btn} style={solid} disabled={busy || !file}>Upload</button>
        {note}
      </form>
    </Card>
  );
}

export function StoredSheets({ sheets }: { sheets: StoredSheet[] }) {
  const { busy, send, note } = useSend();
  return (
    <Card title="Uploaded" hint="The files are encrypted and can't be downloaded from here.">
      <ul className="grid grid-cols-1 gap-4">
        {sheets.map((s) => (
          <li key={s.id} className="min-w-0 border-t pt-4 first:border-t-0 first:pt-0" style={{ borderColor: "var(--d-line)" }}>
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
            <details className="mt-2 text-sm" style={ink2}>
              <summary className="min-h-10 cursor-pointer py-2">What Claude can see</summary>
              {s.outline.sheets.map((sheet, i) => <MaskedSheet key={i} sheet={sheet} />)}
            </details>
          </li>
        ))}
      </ul>
      <p className="mt-3 min-h-5">{note}</p>
    </Card>
  );
}

const MaskedSheet = ({ sheet }: { sheet: Outline["sheets"][number] }) => (
  <section aria-label={sheet.name} className="mb-5 min-w-0">
    <h3 className="font-medium" style={{ color: "#fff" }}>{sheet.name}</h3>
    <div className="mt-1 max-h-96 overflow-auto">
      <table className="text-left">
        <tbody>
          {sheet.rows.map((r, i) => (
            <tr key={i} className="border-t align-top" style={{ borderColor: "var(--d-line)" }}>
              {r.map((v, j) => <td key={j} className="min-w-28 max-w-72 whitespace-pre-wrap break-words py-2 pr-4">{v}</td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  </section>
);
