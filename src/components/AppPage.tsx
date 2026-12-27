import Image from "next/image";
import Link from "@/components/QuietLink";
import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { cards } from "@/content/ads";
import type { AppPage as Copy } from "@/content/app-pages";
import type { SocialAccount } from "@/lib/content/schema";
import { appColours, shotOf, type AdApp } from "./AppAd";
import { DevicePair } from "./DevicePair";
import { SocialLinks } from "./SocialLinks";

/** An app's own page: short, light and about its user. The investor pages are under /portfolio. */
export function AppPage({ app, copy, accounts, others }: { app: AdApp; copy: Copy; accounts: SocialAccount[]; others: { slug: string; name: string }[] }) {
  const card = cards[app.slug];
  const open = (
    <a href={app.url} target="_blank" rel="noopener" className="app-poster-cta">
      Open {app.name} <ArrowUpRight className="size-4" aria-hidden />
    </a>
  );
  return (
    <article className="app-page theme-light bg-bg text-fg" style={appColours(app)}>
      <section className="app-page-top">
        <div className="container grid items-center gap-10 pt-[calc(var(--nav-h)+2rem)] pb-12 sm:pt-[calc(var(--nav-h)+3.5rem)] sm:pb-16 lg:grid-cols-[1fr_1.15fr] lg:gap-14">
          <div>
            <p className="flex items-center gap-3 text-lg font-semibold">
              <Image src={card.mark} alt="" width={96} height={96} priority className="size-12 shrink-0 object-contain" />
              {app.name}
            </p>
            <h1 className="headline balance mt-5 text-[clamp(2rem,4.4vw,3.5rem)]">{copy.headline}</h1>
            <p className="mt-4 max-w-[52ch] text-lg leading-relaxed text-fg-muted">{copy.lede}</p>
            <div className="mt-7 flex flex-wrap items-center gap-x-4 gap-y-3">
              {open}
              <SocialLinks name={app.name} accounts={accounts} look="icons" />
            </div>
          </div>
          <DevicePair desktop={shotOf(app, "home-desktop")} mobile={app.screens.find((s) => s.kind === "mobile")} priority sizes="(min-width: 1024px) 520px, 75vw" />
        </div>
      </section>

      <section className="container py-12 sm:py-16" aria-labelledby="benefits">
        <h2 id="benefits" className="title text-2xl sm:text-3xl">
          What it does for you
        </h2>
        <ul className="mt-7 grid gap-x-10 gap-y-7 sm:grid-cols-2 lg:grid-cols-3">
          {copy.benefits.map((b) => (
            <li key={b.title} className="app-page-benefit">
              <h3 className="text-lg font-semibold">{b.title}</h3>
              <p className="mt-1.5 leading-relaxed text-fg-muted">{b.body}</p>
            </li>
          ))}
        </ul>
      </section>

      <section className="container grid gap-8 pb-12 sm:grid-cols-2 sm:pb-16" aria-label={`Inside ${app.name}`}>
        {copy.shots.map((s) => (
          <figure key={s.shot} className="max-sm:not-first:hidden">
            <Image src={s.shot.startsWith("/") ? s.shot : shotOf(app, s.shot).src} alt={s.alt} width={1120} height={700} sizes="(min-width: 640px) 560px, 92vw" className="app-page-shot" />
            <figcaption className="mt-3 text-[0.9375rem] text-fg-muted">{s.caption}</figcaption>
          </figure>
        ))}
      </section>

      <section className="app-page-top">
        <div className="container grid gap-10 py-12 sm:py-16 lg:grid-cols-[1.4fr_1fr] lg:gap-16">
          <div>
            <h2 className="title text-2xl sm:text-3xl">How it works</h2>
            <ol className="mt-6 grid gap-5">
              {copy.steps.map((s, i) => (
                <li key={s.title} className="flex gap-4">
                  <span className="app-page-step" aria-hidden>
                    {i + 1}
                  </span>
                  <div>
                    <h3 className="text-lg font-semibold">{s.title}</h3>
                    <p className="mt-0.5 leading-relaxed text-fg-muted">{s.body}</p>
                  </div>
                </li>
              ))}
            </ol>
          </div>
          <div>
            <h2 className="title text-2xl sm:text-3xl">Good to know</h2>
            <ul className="app-poster-points mt-6">
              {copy.goodToKnow.map((g) => (
                <li key={g}>
                  <Check className="size-4 shrink-0" aria-hidden />
                  {g}
                </li>
              ))}
            </ul>
            <div className="mt-8">{open}</div>
          </div>
        </div>
      </section>

      <nav className="container py-10" aria-label="Our other apps">
        <p className="text-sm text-fg-muted">Also from WonderApps</p>
        <ul className="mt-3 flex flex-wrap gap-x-6 gap-y-1 font-medium">
          {others.map((o) => (
            <li key={o.slug}>
              <Link href={`/startups/${o.slug}`} className="inline-flex min-h-11 items-center underline-offset-4 hover:underline">
                {o.name}
              </Link>
            </li>
          ))}
          <li>
            <Link href="/#tools" className="inline-flex min-h-11 items-center gap-1.5 underline-offset-4 hover:underline">
              Free tools <ArrowRight className="size-4" aria-hidden />
            </Link>
          </li>
        </ul>
      </nav>
    </article>
  );
}
