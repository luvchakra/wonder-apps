import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { adLink, ads, type AdId } from "@/content/ads";
import type { Startup } from "@/content/types";
import { Device } from "./Device";

/**
 * One of our own ads: a poster in the app's colour. The tools are always yellow and an ad never is, so
 * nobody mistakes one for a tool's button. The label says whose app it is.
 */
export function AppAd({ app, page, as: Heading = "h2", className = "" }: { app: Startup; page: string; as?: "h2" | "h3"; className?: string }) {
  const ad = ads[app.slug as AdId];
  const shot = app.screens.find((s) => s.src.includes(ad.shot)) ?? app.screens[0];
  return (
    <aside className={`app-ad ${className}`} style={{ "--ad": app.accent } as React.CSSProperties} aria-label={`Advertisement: ${app.name}`}>
      <div className="app-ad-words">
        <p className="text-sm">
          <b>{app.name}</b>, an app by WonderApps
        </p>
        <Heading className="headline balance mt-4 text-[clamp(1.75rem,3.2vw,2.75rem)]">{ad.headline}</Heading>
        <p className="mt-4 max-w-[46ch] leading-relaxed">{ad.body}</p>
        <div className="mt-6 flex flex-wrap items-center gap-x-5 gap-y-3">
          <a href={adLink(app.url, page)} target="_blank" rel="noopener" className="app-ad-cta">
            {ad.cta} <ArrowUpRight className="size-4" aria-hidden />
          </a>
          <Link href={`/startups/${app.slug}`} className="underline underline-offset-4">
            About {app.name}
          </Link>
        </div>
      </div>
      <Device shot={shot} className="app-ad-shot" sizes="(min-width: 1024px) 480px, 88vw" />
    </aside>
  );
}
