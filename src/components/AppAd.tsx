import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { ads, type AdId } from "@/content/ads";
import type { Startup } from "@/content/types";
import { waysOfWise } from "@/content/ways-of-wise";
import { Device } from "./Device";

/** What an ad needs to know about an app. */
export type AdApp = Pick<Startup, "slug" | "name" | "url" | "accent" | "screens">;

/*
 * Class names here avoid words like "ad-strip" and "app-ad": public ad-blocking lists hide those, and these
 * are links to our own apps, with no outside ad network and nothing that follows a visitor.
 */

/** A thin advert for one feature of an app, between groups of tools on the home page. */
export function AdStrip({ app, feature }: { app: AdApp; feature: string }) {
  return (
    <aside className="feature-strip" style={{ "--ad": app.accent } as React.CSSProperties} aria-label={`${app.name}, an app by WonderApps`}>
      <a href={app.url} target="_blank" rel="noopener">
        <span>
          <small>{app.name}, an app by WonderApps</small>
          {feature}
        </span>
        <ArrowUpRight className="size-5 shrink-0" aria-hidden />
      </a>
    </aside>
  );
}

/**
 * One of our own ads: a poster in the app's colour. The tools are always yellow and an ad never is, so
 * nobody mistakes one for a tool's button. The label says whose app it is.
 */
export function AppAd({ app, as: Heading = "h2", className = "" }: { app: AdApp; as?: "h2" | "h3"; className?: string }) {
  const ad = ads[app.slug as AdId];
  const shot = app.screens.find((s) => s.src.includes(ad.shot)) ?? app.screens[0];
  return (
    <aside className={`app-poster ${className}`} style={{ "--ad": app.accent } as React.CSSProperties} aria-label={`${app.name}, an app by WonderApps`}>
      <div className="app-poster-words">
        <p className="text-sm">
          <b>{app.name}</b>, an app by WonderApps
        </p>
        <Heading className="headline balance mt-4 text-[clamp(1.75rem,3.2vw,2.75rem)]">{ad.headline}</Heading>
        <p className="mt-4 max-w-[46ch] leading-relaxed">{ad.body}</p>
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
      </div>
      <Device shot={shot} className="app-poster-shot" sizes="(min-width: 1024px) 480px, 88vw" />
    </aside>
  );
}
