import type { ReactNode } from "react";

/** The top of every dashboard page: its name, one short line only when it says something the page doesn't, and its controls. */
export function PageHead({ title, note, above, children }: { title: ReactNode; note?: ReactNode; above?: ReactNode; children?: ReactNode }) {
  return (
    <header className="flex flex-wrap items-center justify-between gap-x-5 gap-y-3">
      <div className="min-w-0">
        {above ? <div className="mb-2">{above}</div> : null}
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {note ? <p className="mt-1 max-w-2xl text-sm" style={{ color: "var(--d-ink-3)" }}>{note}</p> : null}
      </div>
      {children}
    </header>
  );
}
