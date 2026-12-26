import type { Metadata } from "next";
import Link from "next/link";
import { Card } from "@/components/dashboard/parts";
import { CompanyForm } from "@/components/dashboard/pitch/client";
import { PitchPage } from "@/components/dashboard/pitch/PitchPage";
import { Slide } from "@/components/dashboard/pitch/Slide";
import { drawDeck } from "@/lib/pitch/deck";
import { gaps } from "@/lib/pitch/fill";
import { palette } from "@/lib/pitch/palette";

export const metadata: Metadata = { title: "Pitch decks" };
export const dynamic = "force-dynamic";

export default function PitchIndex() {
  return (
    <PitchPage head={() => ({ title: "Pitch decks.", intro: "Investor material for each app. Only you can see it, and nothing here is sent to anyone." })}>
      {({ packs, company }) => (
        <>
          <ul className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
            {packs.map((p) => {
              const open = gaps(p, company).length;
              return (
                <li key={p.id}>
                  <Link href={`/dashboard/pitch/${p.id}`} className="dash-card block h-full overflow-hidden transition-colors hover:bg-white/5">
                    <span aria-hidden className="block"><Slide slide={drawDeck(p, company)[0]} hex={palette(p.theme)} number={1} flat /></span>
                    <span className="block p-5">
                      <span className="block text-lg font-semibold">{p.name}</span>
                      <span className="mt-1 block text-sm" style={{ color: "var(--d-ink-2)" }}>{p.line}</span>
                      <span className="mt-3 block text-[13px]" style={{ color: "var(--d-ink-3)" }}>
                        {p.hold ? "On hold, not for sharing" : p.ready ? "Ready to share" : open ? `Draft, ${open} ${open === 1 ? "detail" : "details"} for you to add` : "Draft"}
                      </span>
                    </span>
                  </Link>
                </li>
              );
            })}
          </ul>
          <Card title="About you and the company" hint="Used in all the decks. Anything left empty shows in the files as a marked gap, never as a guess.">
            <CompanyForm key={company.version} company={company} />
          </Card>
        </>
      )}
    </PitchPage>
  );
}
