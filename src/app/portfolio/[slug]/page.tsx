import type { Metadata } from "next";
import { pageMeta } from "@/lib/page-meta";
import Link from "@/components/QuietLink";
import { notFound } from "next/navigation";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { getDeck, getSocialAccounts, getStartup, getStartups } from "@/lib/content/load";
import { BusinessModel, DeckSection, FactsStrip, Gallery, HowItWorks, Market, MoatAndTraction, Problem, RoadmapAndAsk, Solution, StartupHero } from "@/components/StartupSections";

type Params = { slug: string };

export const dynamicParams = false;

export async function generateStaticParams(): Promise<Params[]> {
  return (await getStartups()).map((s) => ({ slug: s.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const s = await getStartup(slug);
  if (!s) return {};
  return { ...pageMeta({ title: `${s.name} for investors`, description: s.oneLiner, path: `/portfolio/${slug}`, image: s.screens[0].src }), robots: { index: false, follow: true } };
}

export default async function StartupPage({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const [startups, deck, social] = await Promise.all([getStartups(), getDeck(slug), getSocialAccounts()]);
  const s = startups.find((x) => x.slug === slug);
  if (!s || !deck) notFound();
  const idx = startups.findIndex((x) => x.slug === s.slug);
  const prev = startups[(idx + startups.length - 1) % startups.length];
  const next = startups[(idx + 1) % startups.length];

  return (
    <article style={{ "--accent": s.accent, "--accent-soft": s.accentSoft } as React.CSSProperties}>
      <StartupHero s={s} accounts={social.filter((a) => a.app === s.slug)} />
      <FactsStrip s={s} />
      <DeckSection deck={deck} />
      <Problem s={s} />
      <Solution s={s} />
      <HowItWorks s={s} />
      <Gallery s={s} />
      <Market s={s} />
      <BusinessModel s={s} />
      <MoatAndTraction s={s} />
      <RoadmapAndAsk s={s} />

      <nav className="theme-dark border-t border-line bg-bg text-fg" aria-label="More from the portfolio">
        <div className="container grid divide-y divide-line sm:grid-cols-2 sm:divide-x sm:divide-y-0">
          <Link href={`/portfolio/${prev.slug}`} className="group flex items-center gap-4 py-8 sm:pr-8">
            <ArrowLeft className="size-5 text-fg-subtle transition-transform group-hover:-translate-x-1" />
            <span>
              <span className="block text-xs text-fg-subtle">Previous</span>
              <span className="block text-xl font-semibold tracking-tight">{prev.name}</span>
            </span>
          </Link>
          <Link href={`/portfolio/${next.slug}`} className="group flex items-center justify-end gap-4 py-8 text-right sm:pl-8">
            <span>
              <span className="block text-xs text-fg-subtle">Next</span>
              <span className="block text-xl font-semibold tracking-tight">{next.name}</span>
            </span>
            <ArrowRight className="size-5 text-fg-subtle transition-transform group-hover:translate-x-1" />
          </Link>
        </div>
      </nav>
    </article>
  );
}
