import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { OldHomeLinks } from "@/components/OldHomeLinks";
import { SocialLinks } from "@/components/SocialLinks";
import { AdStrip } from "@/components/AppAd";
import { CategoryRibbon } from "@/components/tools/CategoryRibbon";
import { FileCounter } from "@/components/tools/FileCounter";
import { FilePromise } from "@/components/tools/FilePromise";
import { ToolFinder } from "@/components/tools/ToolFinder";
import { ToolLinks } from "@/components/tools/ToolLinks";
import { categories, lastStrip, type AdId } from "@/content/ads";
import { site } from "@/content/site";
import { waysOfWise } from "@/content/ways-of-wise";
import { accentInk } from "@/lib/accent";
import { getSocialAccounts, getStartups } from "@/lib/content/load";
import { pageMeta, TOOLS_IMAGE } from "@/lib/page-meta";

const title = "Free online tools for photos, PDFs and forms";

export const metadata: Metadata = {
  ...pageMeta({
    title,
    description: "Resize a photo for a form, compress an image to an exact size, merge, split or sign a PDF. Free, no sign-up, nothing uploaded. From the makers of WonderHome, WonderWorks and more.",
    path: "/",
    image: TOOLS_IMAGE,
  }),
  title: { absolute: `${site.name}: ${title}` },
};

export default async function Home() {
  const [startups, social] = await Promise.all([getStartups(), getSocialAccounts()]);
  const apps = [...startups, waysOfWise];
  const appBySlug = (slug: AdId) => apps.find((s) => s.slug === slug)!;
  const accountsOf = (slug: string) => social.filter((a) => a.app === slug);
  const data = {
    "@context": "https://schema.org",
    "@graph": [
      { "@type": "WebSite", name: site.name, url: site.url },
      { "@type": "Organization", name: site.name, url: site.url, logo: `${site.url}/apple-icon.png` },
    ],
  };
  return (
    <>
      <div data-home hidden />
      <OldHomeLinks />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />

      <section id="tools" className="theme-light bg-bg pt-[var(--nav-h)] text-fg" aria-labelledby="tools-title">
        <CategoryRibbon />
        <div className="container pt-5 pb-14 sm:pt-10 sm:pb-20">
          <h1 id="tools-title" className="sr-only">
            Free online tools
          </h1>
          <ToolFinder intro={<FilePromise short className="mt-3" />}>
            {categories.map((c) => (
              <section key={c.id} id={c.id} aria-labelledby={`${c.id}-title`} className="mt-8 scroll-mt-[calc(var(--nav-h)+1rem)]">
                <h2 id={`${c.id}-title`} className="title mb-3 text-2xl">
                  {c.title}
                </h2>
                <div className="grid gap-3">
                  {c.rows.map((r) => (
                    <div key={r.feature}>
                      <ToolLinks slugs={r.tools} className="tool-links-cols" />
                      <AdStrip app={appBySlug(r.app)} strip={r} accounts={accountsOf(r.app)} />
                    </div>
                  ))}
                </div>
              </section>
            ))}
          </ToolFinder>
          <FileCounter />
          <div className="mt-4">
            <AdStrip app={appBySlug(lastStrip.app)} strip={lastStrip} accounts={accountsOf(lastStrip.app)} />
          </div>
        </div>
      </section>

      <section id="apps" className="theme-dark scroll-mt-[var(--nav-h)] bg-bg text-fg" aria-labelledby="apps-title">
        <div className="container py-14 sm:py-20">
          <h2 id="apps-title" className="display balance max-w-3xl text-[clamp(2.25rem,5vw,4rem)]">
            Free tools for the small jobs. <span className="text-gradient">Apps for the big ones.</span>
          </h2>
          <p className="mt-5 max-w-xl text-lg text-fg-muted">Fix a photo or a PDF right here. No sign-up, no watermark, and your file never leaves your device.</p>
          <ul className="app-cards mt-10">
            {apps.map((s) => (
              <li key={s.slug}>
                <a href={s.url} target="_blank" rel="noopener" style={{ "--ad": accentInk(s.accent) } as React.CSSProperties}>
                  <span>
                    <b>{s.name}</b>
                    <small>{s.tagline}</small>
                  </span>
                  <ArrowUpRight className="size-5 shrink-0" aria-hidden />
                </a>
                <SocialLinks name={s.name} accounts={accountsOf(s.slug)} className="px-[1.1rem] pb-1" />
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
