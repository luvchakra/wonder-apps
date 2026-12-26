import Link from "next/link";
import { AlertTriangle, Hand } from "lucide-react";
import { alertWords, besideWords } from "@/lib/releases/alert-email";
import { APPS, besideFailed, changeNumber, changePath, needAnswer, problems } from "@/lib/releases/model";
import { readReleasesOnce } from "@/lib/releases/store";

/** On every dashboard page while a change waits for an answer, the pipeline has stopped one, or something that ran beside a release failed. */
export async function ReleaseAlerts() {
  const { changes } = await readReleasesOnce();
  const stops = [...needAnswer(changes), ...problems(changes)];
  const l = [...stops.map((c) => ({ c, late: false })), ...changes.filter(besideFailed).map((c) => ({ c, late: true }))];
  if (!l.length) return null;
  return (
    <section aria-label="Release alerts" className="mb-6 grid grid-cols-1 gap-3">
      {l.map(({ c, late }) => {
        const held = c.state === "held" && !late;
        const Icon = held ? Hand : AlertTriangle;
        return (
          <p key={`${c.id}${late}`} className="flex items-start gap-3 rounded-2xl px-4 py-3 text-sm" style={{ background: held ? "rgba(250,178,25,0.1)" : "rgba(230,103,103,0.1)", color: "var(--d-ink-2)" }}>
            <Icon className="mt-0.5 size-4 shrink-0" style={{ color: held ? "var(--d-warn)" : "var(--d-bad)" }} aria-hidden />
            <span className="min-w-0">
              <Link href={changePath(c.id)} className="font-semibold underline-offset-2 hover:underline" style={{ color: "#fff" }}>
                {APPS[c.app]}: {changeNumber(c.id)} {late ? "is live, but a test failed" : held ? "needs your answer" : "stopped"}
              </Link>
              <span className="block">{c.title}</span>
              <span className="block" style={{ color: "var(--d-ink-3)" }}>{(late ? besideWords(c) : alertWords(c)).what}</span>
            </span>
          </p>
        );
      })}
    </section>
  );
}
