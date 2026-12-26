import type { Metadata } from "next";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { AppAd } from "@/components/AppAd";
import { OldHomeLinks } from "@/components/OldHomeLinks";
import { FileCounter } from "@/components/tools/FileCounter";
import { ToolLinks } from "@/components/tools/ToolLinks";
import { adLink, jobs } from "@/content/ads";
import { site } from "@/content/site";
import { accentInk } from "@/lib/accent";
import { getStartups } from "@/lib/content/load";
import { pageMeta, TOOLS_IMAGE } from "@/lib/page-meta";

const title = "Free PDF and image tools, and apps for the bigger jobs";

export const metadata: Metadata = {
  ...pageMeta({
    title,
    description: "Resize a photo for a form, compress an image to an exact size, merge, split or sign a PDF. Free, no sign-up, nothing uploaded. From the makers of five live apps.",
    path: "/",
    image: TOOLS_IMAGE,
  }),
  title: { absolute: `${site.name}: ${title}` },
};

export default async function Home() {
  const startups = await getStartups();
  const data = { "@context": "https://schema.org", "@type": "WebSite", name: site.name, url: site.url };
  return (
    <>
      <div data-home hidden />
      <OldHomeLinks />
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(data) }} />

      <section className="theme-dark bg-bg text-fg" aria-labelledby="hero-title">
        <div className="container grid items-center gap-10 pt-[calc(var(--nav-h)+3rem)] pb-14 sm:pt-[calc(var(--nav-h)+5rem)] sm:pb-20 lg:grid-cols-12 lg:gap-14">
          <div className="lg:col-span-7">
            <h1 id="hero-title" className="display balance text-[clamp(2.6rem,6.4vw,5.25rem)]">
              Free tools for the small jobs. <span className="text-gradient">Apps for the big ones.</span>
            </h1>
            <p className="lede mt-6 max-w-xl text-[clamp(1.0625rem,1.6vw,1.3rem)] text-fg-muted">
              Fix a photo or a PDF right here. No sign-up, no watermark, and your file never leaves your device.
            </p>
          </div>
          <div className="lg:col-span-5">
            <FileCounter />
          </div>
        </div>
      </section>

      <div id="tools" className="theme-light scroll-mt-[var(--nav-h)] bg-bg text-fg">
        <div className="container grid gap-20 py-16 sm:gap-28 sm:py-24">
          {jobs.map((job, i) => (
            <section key={job.id} aria-labelledby={`${job.id}-title`} className="grid gap-8 lg:grid-cols-12 lg:items-center lg:gap-12">
              <div className={`lg:col-span-5 ${i % 2 ? "lg:order-2" : ""}`}>
                <h2 id={`${job.id}-title`} className="headline balance text-[clamp(1.75rem,3.2vw,2.5rem)]">
                  {job.title}
                </h2>
                <ToolLinks slugs={job.tools} className="mt-6" />
              </div>
              <AppAd app={startups.find((s) => s.slug === job.app)!} page={`home-${job.id}`} as="h3" className="lg:col-span-7" />
            </section>
          ))}
        </div>
      </div>

      <section id="apps" className="theme-dark section scroll-mt-[var(--nav-h)] bg-bg text-fg" aria-labelledby="apps-title">
        <div className="container">
          <h2 id="apps-title" className="headline balance max-w-3xl text-[clamp(2rem,5vw,3.5rem)]">
            Five apps, all live
          </h2>
          <ul className="mt-10 divide-y divide-line border-y border-line">
            {startups.map((s) => (
              <li key={s.slug} className="grid gap-x-8 gap-y-3 py-7 lg:grid-cols-12 lg:items-baseline">
                <h3 className="title text-2xl lg:col-span-3" style={{ color: accentInk(s.accent) }}>
                  {s.name}
                </h3>
                <p className="text-lg text-fg-muted lg:col-span-5">{s.tagline}</p>
                <p className="flex flex-wrap gap-x-6 gap-y-2 text-[15px] font-medium lg:col-span-4 lg:justify-end">
                  <a href={adLink(s.url, "home-apps")} target="_blank" rel="noopener" aria-label={`Open ${s.name}`} className="inline-flex items-center gap-1 underline-offset-4 hover:underline">
                    Open the app <ArrowUpRight className="size-4" aria-hidden />
                  </a>
                  <Link href={`/startups/${s.slug}`} aria-label={`About ${s.name}`} className="text-fg-muted underline-offset-4 hover:text-fg hover:underline">
                    About it
                  </Link>
                </p>
              </li>
            ))}
          </ul>
          <p className="mt-8 text-fg-muted">
            Investing or partnering?{" "}
            <Link href="/portfolio" className="text-fg underline underline-offset-4">
              See the investor portfolio
            </Link>
          </p>
        </div>
      </section>
    </>
  );
}
