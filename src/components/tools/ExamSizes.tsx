import Link from "@/components/QuietLink";
import { CHECKED, type Exam } from "@/content/exams";
import { toolPath } from "@/content/tools";

/** What each exam's own notice asks for. One exam shows its other rules too; the list links to each exam's page. */
export function ExamSizes({ exams }: { exams: Exam[] }) {
  const one = exams.length === 1;
  return (
    <section className="mt-14" aria-labelledby="exam-sizes">
      <h2 id="exam-sizes" className="title text-2xl">
        {one ? `What the ${exams[0].name} notice asks for` : "Sizes by exam"}
      </h2>
      {exams.map((e) => (
        <div key={e.slug} className="mt-5">
          {one ? null : (
            <h3 className="text-lg font-semibold">
              <Link href={toolPath(e.slug)} className="underline underline-offset-4">
                {e.name}
              </Link>
            </h3>
          )}
          <dl className="mt-2 divide-y divide-line border-y border-line">
            {e.files.map((f) => (
              <div key={f.what} className="py-3 leading-relaxed sm:grid sm:grid-cols-5 sm:gap-6">
                <dt className="font-semibold sm:col-span-2">{f.what}</dt>
                <dd className="text-fg-muted sm:col-span-3">
                  {f.asks}
                  {one ? <span className="block">Set here: {`${f.width} × ${f.height} pixels, ${f.min} to ${f.max} KB`}</span> : null}
                </dd>
              </div>
            ))}
          </dl>
          {one ? (
            <>
              <ul className="mt-5 list-disc space-y-2 pl-5 leading-relaxed">
                {e.rules.map((r) => (
                  <li key={r}>{r}</li>
                ))}
              </ul>
              <p className="mt-4 text-[15px] text-fg-muted">{e.note}</p>
            </>
          ) : null}
          <p className="mt-2 text-[15px] text-fg-muted">
            Source:{" "}
            {e.sources.map((s, i) => (
              <span key={s.url}>
                {i ? "; " : ""}
                <a href={s.url} target="_blank" rel="noopener" className="underline underline-offset-4">
                  {s.title}
                </a>
              </span>
            ))}
            .
          </p>
        </div>
      ))}
      <p className="mt-4 text-[15px] text-fg-muted">
        Read on {CHECKED}. Limits change, so follow the notice for your own form. We are not connected with any exam body.
      </p>
    </section>
  );
}
