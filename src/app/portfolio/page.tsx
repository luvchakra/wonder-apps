import { accentInk } from "@/lib/accent";
import type { Metadata } from "next";
import { pageMeta } from "@/lib/page-meta";
import Link from "@/components/QuietLink";
import { ArrowRight, ArrowUpRight, Download, FileText, Presentation } from "lucide-react";
import { AppLink } from "@/components/AppLink";
import { Hero } from "@/components/Hero";
import { Showcase } from "@/components/Showcase";
import { Reveal } from "@/components/Reveal";
import { Stat } from "@/components/Stats";
import { ContactForm } from "@/components/ContactForm";
import { SectionHeading } from "@/components/ui";
import { deckFile } from "@/content/decks";
import { waysOfWise, type PortfolioApp } from "@/content/ways-of-wise";
import { totalsFor } from "@/content/progress";
import { getLatestProgress, getSocialAccounts, getStartups } from "@/lib/content/load";

/**
 * The investor home page that stood at / until the free tools replaced it (December 2026), kept whole.
 * To bring it back, move this file to src/app/page.tsx. Not in the sitemap and not indexed.
 */
export const metadata: Metadata = {
  ...pageMeta({
    title: "Investor portfolio",
    description: "Startups by WonderApps, each with a live product: market cases with cited sources, progress and downloadable investor decks.",
    path: "/portfolio",
  }),
  robots: { index: false, follow: true },
};

export default async function Portfolio() {
  const [startups, latest, social] = await Promise.all([getStartups(), getLatestProgress(), getSocialAccounts()]);
  // Floored to the hundred so the copy can never overstate what the trackers show.
  const shippedFloor = Math.floor(totalsFor([...latest.values()].flatMap((l) => l.rows)).done / 100) * 100;
  const citedFigures = startups.reduce((n, s) => n + s.market.figures.length, 0);
  const apps: PortfolioApp[] = [...startups.map((s) => ({ ...s, deepDive: true })), waysOfWise];
  return (
    <>
      <div data-no-back hidden />
      <Hero products={apps.map(({ slug, name, url, category, accent, screens, deepDive }) => ({ slug, name, url, category, accent, screens, deepDive }))} />

      {/* Snapshot */}
      <section id="snapshot" className="theme-light section bg-bg text-fg" aria-labelledby="snapshot-title">
        <div className="container">
          <Reveal>
            <SectionHeading
              eyebrow="Portfolio at a glance"
              title={<span id="snapshot-title">Pick the market you believe in.</span>}
              lede="Each company is its own opportunity with its own customer, market and business model. Compare them here, then open the deep dive or the deck for the one that fits your thesis."
            />
          </Reveal>
          <div className="mt-14 overflow-hidden rounded-3xl border border-line">
            <ul className="divide-y divide-line">
              {startups.map((s, i) => (
                <Reveal as="li" key={s.slug} delay={(i % 3) * 0.05} className="grid gap-5 bg-bg p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
                  <div className="lg:col-span-4">
                    <p className="eyebrow" style={{ color: accentInk(s.accent) }}>
                      {s.category}
                    </p>
                    <h3 className="title mt-2 text-2xl">{s.name}</h3>
                    <p className="mt-1 text-sm text-fg-muted">{s.tagline}</p>
                  </div>
                  <div className="lg:col-span-4">
                    <p className="display text-[clamp(1.75rem,3vw,2.5rem)] leading-none" style={{ color: accentInk(s.accent) }}>
                      {s.market.figures[0]?.figure}
                    </p>
                    <p className="mt-2 text-sm leading-snug text-fg-muted">{s.market.figures[0]?.label}</p>
                    <p className="mt-1.5 text-xs text-fg-subtle">
                      {s.market.figures[0]?.source.publisher}, {s.market.figures[0]?.source.year}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium lg:col-span-4 lg:justify-end">
                    <Link href={`/portfolio/${s.slug}`} className="inline-flex items-center gap-1.5 rounded-full bg-fg px-4 py-2 text-bg transition-opacity hover:opacity-85">
                      Deep dive <ArrowRight className="size-3.5" />
                    </Link>
                    <Link href={`/portfolio/${s.slug}#deck`} className="inline-flex items-center gap-1.5 hover:underline underline-offset-4" style={{ color: accentInk(s.accent) }}>
                      <Presentation className="size-4" /> View deck
                    </Link>
                    <a href={deckFile(s.slug)} download className="inline-flex items-center gap-1.5 text-fg-muted hover:text-fg hover:underline underline-offset-4">
                      <Download className="size-4" /> PDF
                    </a>
                  </div>
                </Reveal>
              ))}
              <Reveal as="li" className="grid gap-5 bg-bg p-6 sm:p-8 lg:grid-cols-12 lg:items-center">
                <div className="lg:col-span-4">
                  <p className="eyebrow" style={{ color: accentInk(waysOfWise.accent) }}>
                    {waysOfWise.category}
                  </p>
                  <h3 className="title mt-2 text-2xl">{waysOfWise.name}</h3>
                  <p className="mt-1 text-sm text-fg-muted">{waysOfWise.tagline}</p>
                </div>
                <div className="lg:col-span-4">
                  <p className="display text-[clamp(1.75rem,3vw,2.5rem)] leading-none" style={{ color: accentInk(waysOfWise.accent) }}>
                    {waysOfWise.traction[0].value}
                  </p>
                  <p className="mt-2 text-sm leading-snug text-fg-muted">episodes of about five minutes, ready to watch</p>
                </div>
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-sm font-medium lg:col-span-4 lg:justify-end">
                  <a href={waysOfWise.url} target="_blank" rel="noopener" className="inline-flex items-center gap-1.5 rounded-full bg-fg px-4 py-2 text-bg transition-opacity hover:opacity-85">
                    Open the live product <ArrowUpRight className="size-3.5" />
                  </a>
                </div>
              </Reveal>
            </ul>
          </div>
          <div className="mt-10 grid gap-4 sm:grid-cols-2">
            <Reveal delay={0}>
              <Stat label="Cited market figures" value={String(citedFigures)} note="Every one links to its publisher" />
            </Reveal>
            <Reveal delay={0.06}>
              <Stat label="Tracked stories shipped" value={`${shippedFloor.toLocaleString("en-US")}+`} note="Progress you can check, story by story" />
            </Reveal>
          </div>
        </div>
      </section>

      {/* Portfolio */}
      <div id="portfolio" className="scroll-mt-[var(--nav-h)]">
        <div className="theme-dark bg-bg text-fg">
          <div className="container pt-24 pb-4 text-center sm:pt-32">
            <Reveal>
              <SectionHeading eyebrow="The portfolio" title="Each a complete company." lede="Scroll through each product, then open a deep dive for problem, market, model, moat, execution, roadmap and deck." align="center" />
            </Reveal>
          </div>
        </div>
        {apps.map((s, i) => (
          <Showcase key={s.slug} s={s} accounts={social.filter((a) => a.app === s.slug)} index={i} />
        ))}
      </div>

      {/* Founder */}
      <section id="founder" className="theme-light section bg-bg-soft text-fg" aria-labelledby="founder-title">
        <div className="container grid items-start gap-12 lg:grid-cols-12">
          <Reveal className="lg:col-span-5">
            <SectionHeading eyebrow="Who's building this" title={<span id="founder-title">Founder-led. Specified in writing, checked story by story.</span>} />
          </Reveal>
          <Reveal delay={0.1} className="lg:col-span-7">
            <div className="card p-7 sm:p-10">
              <p className="lede text-lg text-fg-muted">
                WonderApps is led by its founder, who designs each product as a complete specification, with a security baseline and acceptance criteria for every part, and has it built and checked story by story before anything goes live.
              </p>
              <p className="mt-5 leading-relaxed text-fg-muted">
                The result: live products and more than {shippedFloor.toLocaleString("en-US")} tracked stories shipped, with progress anyone doing diligence can follow on the tracker page. The founder&apos;s operating history and background are shared directly in conversation.
              </p>
              <div className="mt-8 flex flex-wrap gap-3">
                <Link href="/contact" className="inline-flex h-11 items-center gap-2 rounded-full bg-fg px-5 font-medium text-bg transition-opacity hover:opacity-85">
                  Meet the founder <ArrowRight className="size-4" />
                </Link>
                <Link href="/appstracker" className="inline-flex h-11 items-center gap-2 rounded-full px-5 font-medium text-accent-ink hover:underline underline-offset-4">
                  <FileText className="size-4" /> See the engineering trackers
                </Link>
              </div>
            </div>
          </Reveal>
        </div>
      </section>

      {/* Contact */}
      <section id="contact" className="theme-dark section bg-bg text-fg" aria-labelledby="contact-title">
        <div className="container grid gap-12 lg:grid-cols-12">
          <Reveal className="lg:col-span-5">
            <SectionHeading eyebrow="Get in touch" title={<span id="contact-title">Interested in one? Or more than one?</span>} lede="Investors, strategic partners and design customers: tell us which product caught your eye. Decks are on the deep dives; engineering trackers and live walkthroughs are available on request." />
            <ul className="mt-10 grid gap-3">
              {apps.map((s) => (
                <li key={s.slug}>
                  <AppLink app={s} className="group flex items-center justify-between rounded-2xl border border-line px-5 py-4 transition-colors hover:bg-fg/5">
                    <span className="flex items-center gap-3">
                      <span className="size-2.5 rounded-full" style={{ background: s.accent }} />
                      <span className="font-medium">{s.name}</span>
                      <span className="hidden text-sm text-fg-subtle sm:inline">{s.category}</span>
                    </span>
                    <ArrowRight className="size-4 text-fg-subtle transition-transform group-hover:translate-x-1" />
                  </AppLink>
                </li>
              ))}
            </ul>
          </Reveal>
          <Reveal delay={0.1} className="lg:col-span-7">
            <ContactForm products={apps.map(({ slug, name, accent }) => ({ slug, name, accent }))} />
          </Reveal>
        </div>
      </section>
    </>
  );
}
