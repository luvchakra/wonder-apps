import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Download, Printer } from "lucide-react";
import { DevMarkdown } from "@/components/dashboard/DevMarkdown";
import { Card, Fold } from "@/components/dashboard/parts";
import { AnswersForm, CopyButton, ReadyButton, Room } from "@/components/dashboard/pitch/client";
import { PitchPage } from "@/components/dashboard/pitch/PitchPage";
import { Viewer } from "@/components/dashboard/pitch/Viewer";
import { dashboardConfig } from "@/lib/dashboard/config";
import { drawDeck } from "@/lib/pitch/deck";
import { count, fill, gaps, valuesOf } from "@/lib/pitch/fill";
import { CASES, rupees, summary } from "@/lib/pitch/model";
import { palette } from "@/lib/pitch/palette";
import { DOCS, type DocKey, type Pack } from "@/lib/pitch/schema";

export const metadata: Metadata = { title: "Pitch deck" };
export const dynamic = "force-dynamic";

const pill = "inline-flex min-h-10 items-center gap-2 rounded-full px-4 text-sm font-medium hover:bg-white/10";
const line = { border: "1px solid var(--d-line)" };

export default async function PitchApp({ params }: { params: Promise<{ app: string }> }) {
  const { app } = await params;
  return (
    <PitchPage
      head={(s) => {
        const p = s.packs.find((x) => x.id === app);
        if (s.state === "ok" && !p) notFound();
        return { title: p?.name ?? "Pitch deck", intro: p?.line ?? "" };
      }}
    >
      {({ packs, company }) => {
        const p = packs.find((x) => x.id === app)!;
        const values = valuesOf(p, company);
        const open = gaps(p, company);
        const files = `/api/dashboard/pitch/${p.id}`;
        return (
          <>
            {p.hold ? <p role="note" className="rounded-2xl px-5 py-4 text-sm" style={{ background: "rgba(250,178,25,0.12)", color: "#ffe2a8" }}><strong>On hold.</strong> {p.hold}</p> : null}

            <Viewer name={p.name} slides={drawDeck(p, company)} hex={palette(p.theme)} pptx={`${files}/deck.pptx`} print={`/dashboard/print/${p.id}/deck`} />

            <div className="flex flex-wrap items-center gap-3">
              <a href={`${files}/all.zip`} download className={pill} style={line}><Download className="size-4" /> Everything for an investor (zip)</a>
              {p.hold ? null : <ReadyButton key={p.version} id={p.id} version={p.version} ready={p.ready} />}
            </div>

            <Card title="Only you can decide these" hint={open.length ? `Still open: ${open.join("; ")}. Until you add them, the files show a marked gap.` : "All filled in."}>
              <AnswersForm key={p.version} id={p.id} version={p.version} answers={p.answers} />
              <p className="mt-4 text-[13px]" style={{ color: "var(--d-ink-3)" }}>
                The founder and company details are shared by all the decks: <Link href="/dashboard/pitch" className="underline underline-offset-2">change them here</Link>.
              </p>
            </Card>

            {(Object.keys(DOCS) as DocKey[]).map((k) => {
              const text = fill(p.docs[k], values);
              return (
                <section key={k} aria-label={DOCS[k].name} className="dash-card px-5 sm:px-6"><Fold title={DOCS[k].name}>
                  <p className="mb-4 text-xs" style={{ color: "var(--d-ink-3)" }}>{DOCS[k].use}</p>
                  <div className="mb-4 flex flex-wrap gap-2">
                    <a className={pill} style={line} href={`${files}/${k}.docx`} download><Download className="size-4" /> Word</a>
                    <a className={pill} style={line} href={`/dashboard/print/${p.id}/${k}`} target="_blank" rel="noopener"><Printer className="size-4" /> PDF</a>
                    {k === "emails" ? <CopyButton text={text.replaceAll("**", "")} /> : null}
                  </div>
                  <DevMarkdown markdown={text} base={dashboardConfig.origin()} openSections={k === "onepager" ? 99 : 1} />
                </Fold></section>
              );
            })}

            <Money p={p} href={`${files}/model.xlsx`} />

            <section aria-label="Data room" className="dash-card px-5 sm:px-6"><Fold title="Data room" value="What investors ask to see">
              <Room id={p.id} version={p.version} items={p.room} />
            </Fold></section>
          </>
        );
      }}
    </PitchPage>
  );
}

function Money({ p, href }: { p: Pack; href: string }) {
  const cases = CASES.map((k) => ({ name: k.name, s: summary(p.model, k) }));
  const years = cases[0].s.years;
  const rows: [string, string[]][] = [
    ["Paying customers at year end", years.map((y) => count(y.customers))],
    ["Revenue", years.map((y) => rupees(y.revenue))],
    ["Gross margin", years.map((y) => `${Math.floor(y.margin * 100)}%`)],
    ["Result for the year", years.map((y) => rupees(y.net))],
  ];
  const table = "w-full text-left text-sm";
  const th = "py-2 pr-4 font-medium";
  const td = "whitespace-nowrap border-t py-2 pr-4 tabular-nums";
  const lineColor = { borderColor: "var(--d-line)" };
  return (
    <Card title="Financial model" hint="Three years, month by month, with live formulas. These are working assumptions, not results. Change the blue numbers in Excel.">
      <a className={pill} style={line} href={href} download><Download className="size-4" /> Excel</a>
      <div className="mt-4 grid gap-6 xl:grid-cols-2">
        <div className="overflow-x-auto" role="region" aria-label="Three-year plan" tabIndex={0}>
          <table className={table}>
            <thead><tr style={{ color: "var(--d-ink-3)" }}><th className={th}>Plan</th><th className={th}>Year 1</th><th className={th}>Year 2</th><th className={th}>Year 3</th></tr></thead>
            <tbody>{rows.map(([l, v]) => <tr key={l}><th scope="row" className="border-t py-2 pr-4 font-normal" style={lineColor}>{l}</th>{v.map((x, i) => <td key={i} className={td} style={lineColor}>{x}</td>)}</tr>)}</tbody>
          </table>
        </div>
        <div className="overflow-x-auto" role="region" aria-label="If things go better or worse" tabIndex={0}>
          <table className={table}>
            <thead><tr style={{ color: "var(--d-ink-3)" }}><th className={th}>If things go</th><th className={th}>Most cash needed</th><th className={th}>Pays for itself from</th></tr></thead>
            <tbody>{cases.map(({ name, s }) => <tr key={name}><th scope="row" className="border-t py-2 pr-4 font-normal" style={lineColor}>{name}</th><td className={td} style={lineColor}>{rupees(s.need)}</td><td className={td} style={lineColor}>{s.breakEven ?? "After year 3"}</td></tr>)}</tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
