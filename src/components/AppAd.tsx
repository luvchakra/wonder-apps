import Image from "next/image";
import Link from "next/link";
import { ArrowUpRight, Check } from "lucide-react";
import { ads, type AdId, type Strip } from "@/content/ads";
import type { Startup } from "@/content/types";
import { waysOfWise } from "@/content/ways-of-wise";
import { accentInk } from "@/lib/accent";
import type { SocialAccount } from "@/lib/content/schema";
import { Device } from "./Device";
import { SocialLinks } from "./SocialLinks";

/** What an ad needs to know about an app. */
export type AdApp = Pick<Startup, "slug" | "name" | "url" | "accent" | "screens">;

/*
 * Class names here avoid words like "ad-strip" and "app-ad": public ad-blocking lists hide those, and these
 * are links to our own apps, with no outside ad network and nothing that follows a visitor.
 */

const shotOf = (app: AdApp, name: string) => app.screens.find((s) => s.src.includes(name)) ?? app.screens[0];
const colours = (app: AdApp) => ({ "--ad": app.accent, "--ad-ink": accentInk(app.accent) }) as React.CSSProperties;

function Points({ points, className }: { points: string[]; className: string }) {
  return (
    <ul className={className}>
      {points.map((p) => (
        <li key={p}>
          <Check className="size-4 shrink-0" aria-hidden />
          {p}
        </li>
      ))}
    </ul>
  );
}

/**
 * An advert for one feature of an app, between groups of tools on the home page. A phone shows the logo, the
 * line and one sentence; a wider screen adds more about the app, and its picture. The whole card is the link.
 */
export function AdStrip({ app, strip, accounts }: { app: AdApp; strip: Strip; accounts: SocialAccount[] }) {
  return (
    <aside className="feature-strip" style={colours(app)} aria-label={`${app.name}, an app by WonderApps`}>
      <Image src={ads[strip.app].mark} alt="" width={72} height={72} className="feature-strip-mark" />
      <div className="min-w-0">
        <p className="text-[0.8125rem] text-fg-muted">
          <b>{app.name}</b>, an app by WonderApps
        </p>
        <a href={app.url} target="_blank" rel="noopener" className="feature-strip-link">
          {strip.feature}
        </a>
        <p className="mt-1 text-[0.9375rem] leading-snug text-fg-muted">{strip.detail}</p>
        <Points points={strip.points} className="feature-strip-points" />
        <div className="feature-strip-foot">
          <span className="feature-strip-open" aria-hidden>
            <span className="md:hidden">Take a look</span>
            <span className="max-md:hidden">Open {app.name}</span>
            <ArrowUpRight className="size-4 shrink-0" />
          </span>
          <SocialLinks name={app.name} accounts={accounts} look="icons" />
        </div>
      </div>
      <Image src={shotOf(app, strip.shot).src} alt="" width={480} height={300} sizes="272px" className="feature-strip-shot" />
    </aside>
  );
}

/**
 * One of our own ads: a card in a soft tint of the app's colour, with its logo and picture. The tools are
 * always yellow and an ad never is, so nobody mistakes one for a tool's button. The label says whose app it is.
 */
export function AppAd({ app, accounts, as: Heading = "h2", className = "" }: { app: AdApp; accounts: SocialAccount[]; as?: "h2" | "h3"; className?: string }) {
  const ad = ads[app.slug as AdId];
  return (
    <aside className={`app-poster ${className}`} style={colours(app)} aria-label={`${app.name}, an app by WonderApps`}>
      <div className="app-poster-words">
        <p className="flex items-center gap-3 text-sm text-fg-muted">
          <Image src={ad.mark} alt="" width={72} height={72} className="size-10 shrink-0 object-contain" />
          <span>
            <b className="text-fg">{app.name}</b>, an app by WonderApps
          </span>
        </p>
        <Heading className="headline balance mt-4 text-[clamp(1.75rem,3.2vw,2.75rem)]">{ad.headline}</Heading>
        <p className="mt-4 max-w-[50ch] leading-relaxed text-fg-muted">{ad.body}</p>
        <Points points={ad.points} className="app-poster-points" />
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <a href={app.url} target="_blank" rel="noopener" className="app-poster-cta">
            {ad.cta} <ArrowUpRight className="size-4" aria-hidden />
          </a>
          {app.slug === waysOfWise.slug ? null : (
            <Link href={`/startups/${app.slug}`} className="underline underline-offset-4">
              About {app.name}
            </Link>
          )}
        </div>
        <SocialLinks name={app.name} accounts={accounts} className="mt-3" />
      </div>
      <Device shot={shotOf(app, ad.shot)} className="app-poster-shot" sizes="(min-width: 1024px) 480px, 88vw" />
    </aside>
  );
}
