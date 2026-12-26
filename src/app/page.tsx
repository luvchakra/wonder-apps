import type { Metadata } from "next";
import { ArrowUpRight } from "lucide-react";
import { OldHomeLinks } from "@/components/OldHomeLinks";
import { AdStrip } from "@/components/AppAd";
import { FileCounter } from "@/components/tools/FileCounter";
import { FilePromise } from "@/components/tools/FilePromise";
import { ToolFinder } from "@/components/tools/ToolFinder";
import { ToolLinks } from "@/components/tools/ToolLinks";
import { adLink, lastStrip, toolGroups, type AdId } from "@/content/ads";
import { site } from "@/content/site";
import { waysOfWise } from "@/content/ways-of-wise";
import { accentInk } from "@/lib/accent";
import { getStartups } from "@/lib/content/load";
import { pageMeta, TOOLS_IMAGE } from "@/lib/page-meta";

const title = "Free PDF and image tools: resize, compress, merge, sign";

export const metadata: Metadata = {
  ...pageMeta({
    title,
    description: "Resize a photo for a form, compress an image to an exact size, merge, split or sign a PDF. Free, no sign-up, nothing uploaded. From the makers of six live apps.",
    path: "/",
    image: TOOLS_IMAGE,
  }),
  title: { absolute: `${site.name}: ${title}` },
};

export default async function Home() {
  const apps = [...(await getStartups()), waysOfWise];
  const appBySlug = (slug: AdId) => apps.find((s) => s.slug === slug)!;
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

      <section id="tools" className="theme-light bg-bg text-fg" aria-labelledby="tools-title">
        <div className="container pt-[calc(var(--nav-h)+1.25rem)] pb-14 sm:pt-[calc(var(--nav-h)+2.5rem)] sm:pb-20">
          <ToolFinder
            intro={
              <>
                <h1 id="tools-title" className="mt-6 text-lg font-semibold">
                  Free PDF and image tools
                </h1>
                <FilePromise short className="mt-1" />
              </>
            }
          >
            {toolGroups.map((g) => (
              <div key={g.id} className="mt-4">
                <ToolLinks slugs={g.tools} className="tool-links-cols" />
                <AdStrip app={appBySlug(g.app)} feature={g.feature} page={`home-${g.id}`} />
              </div>
            ))}
          </ToolFinder>
          <FileCounter />
          <AdStrip app={appBySlug(lastStrip.app)} feature={lastStrip.feature} page={`home-${lastStrip.id}`} />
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
                <a href={adLink(s.url, "home-apps")} target="_blank" rel="noopener" style={{ "--ad": accentInk(s.accent) } as React.CSSProperties}>
                  <span>
                    <b>{s.name}</b>
                    <small>{s.tagline}</small>
                  </span>
                  <ArrowUpRight className="size-5 shrink-0" aria-hidden />
                </a>
              </li>
            ))}
          </ul>
        </div>
      </section>
    </>
  );
}
