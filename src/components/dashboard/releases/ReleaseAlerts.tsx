import Link from "next/link";
import { AlertTriangle, Hand } from "lucide-react";
import { alertWords } from "@/lib/releases/alert-email";
import { APPS, changeNumber, changePath, needAnswer, problems } from "@/lib/releases/model";
import { readReleasesOnce } from "@/lib/releases/store";

/** On every dashboard page while a change waits for an answer or the pipeline has stopped one. */
export async function ReleaseAlerts() {
  const { changes } = await readReleasesOnce();
  const l = [...needAnswer(changes), ...problems(changes)];
  if (!l.length) return null;
  return (
    <section aria-label="Release alerts" className="mb-6 grid grid-cols-1 gap-3">
      {l.map((c) => {
        const held = c.state === "held";
        const Icon = held ? Hand : AlertTriangle;
        return (
          <p key={c.id} className="flex items-start gap-3 rounded-2xl px-4 py-3 text-sm" style={{ background: held ? "rgba(250,178,25,0.1)" : "rgba(230,103,103,0.1)", color: "var(--d-ink-2)" }}>
            <Icon className="mt-0.5 size-4 shrink-0" style={{ color: held ? "var(--d-warn)" : "var(--d-bad)" }} aria-hidden />
            <span className="min-w-0">
              <Link href={changePath(c.id)} className="font-semibold underline-offset-2 hover:underline" style={{ color: "#fff" }}>
                {APPS[c.app]}: {changeNumber(c.id)} {held ? "needs your answer" : "stopped"}
              </Link>
              <span className="block">{c.title}</span>
              <span className="block" style={{ color: "var(--d-ink-3)" }}>{alertWords(c).what}</span>
            </span>
          </p>
        );
      })}
    </section>
  );
}
