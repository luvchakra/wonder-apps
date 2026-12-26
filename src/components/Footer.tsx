import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { site } from "@/content/site";
import { isFixedSize, toolPath, tools } from "@/content/tools";
import type { Startup } from "@/content/types";
import { waysOfWise } from "@/content/ways-of-wise";
import type { SiteCopy, SocialAccount } from "@/lib/content/schema";
import { BackToMain } from "./BackToMain";
import { EmailCTA } from "./EmailCTA";
import { Logo, Wordmark } from "./Logo";
import { SocialLinks } from "./SocialLinks";

export function Footer({ products: startups, copy, progressAsOf, social }: { products: Pick<Startup, "slug" | "name">[]; copy: SiteCopy; progressAsOf: string; social: SocialAccount[] }) {
  const channels = [...startups, waysOfWise, { slug: "wonderapps", name: site.name }]
    .map((app) => ({ ...app, accounts: social.filter((a) => a.app === app.slug) }))
    .filter((app) => app.accounts.length);
  return (
    <footer className="theme-dark border-t border-line bg-bg text-fg">
      <div className="container py-14 sm:py-20">
        <div className="back-to-main mb-10">
          <BackToMain variant="footer" />
        </div>
        <div className="grid gap-12 sm:grid-cols-2 lg:grid-cols-[1.4fr_1.1fr_1fr_1fr]">
          <div>
            <Link href="/" className="flex items-center gap-2 text-lg font-semibold tracking-tight">
              <Logo className="h-7 w-auto" />
              <Wordmark className="text-xl" />
            </Link>
            <p className="mt-4 text-[11px] font-semibold uppercase tracking-[0.28em] text-fg-subtle">{copy.tagline}</p>
            <p className="mt-3 max-w-sm text-sm leading-relaxed text-fg-muted">{copy.positioning}</p>
            <div className="mt-6 flex flex-wrap items-center gap-3">
              <Link href={site.contactPath} className="inline-flex items-center gap-1.5 rounded-full bg-fg px-4 py-2 text-sm font-medium text-bg transition-opacity hover:opacity-85">
                Contact the founder <ArrowUpRight className="size-4" />
              </Link>
              <EmailCTA name={site.name} tone="ghostDark" />
            </div>
            {channels.length ? (
              <div className="mt-8">
                <p className="eyebrow text-fg-subtle">Follow our apps</p>
                {channels.map((app) => (
                  <div key={app.slug} className="mt-3">
                    <p className="text-sm">{app.name}</p>
                    <SocialLinks name={app.name} accounts={app.accounts} />
                  </div>
                ))}
              </div>
            ) : null}
          </div>

          <div>
            <p className="eyebrow text-fg-subtle">Free tools</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {tools.filter((t) => !isFixedSize(t)).map((t) => (
                <li key={t.slug}>
                  <Link href={toolPath(t.slug)} className="text-fg-muted transition-colors hover:text-fg">
                    {t.name}
                  </Link>
                </li>
              ))}
            </ul>
          </div>

          <div>
            <p className="eyebrow text-fg-subtle">Portfolio</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {startups.map((s) => (
                <li key={s.slug}>
                  <Link href={`/startups/${s.slug}`} className="text-fg-muted transition-colors hover:text-fg">
                    {s.name}
                  </Link>
                </li>
              ))}
              <li>
                <a href={waysOfWise.url} target="_blank" rel="noopener" className="text-fg-muted transition-colors hover:text-fg">
                  {waysOfWise.name}
                </a>
              </li>
              <li>
                <Link href="/portfolio" className="text-fg-muted transition-colors hover:text-fg">
                  Investor portfolio
                </Link>
              </li>
              <li>
                <Link href="/decks" className="text-fg-muted transition-colors hover:text-fg">
                  Investor decks
                </Link>
              </li>
              <li>
                <Link href="/appstracker" className="text-fg-muted transition-colors hover:text-fg">
                  Engineering tracker
                </Link>
              </li>
              <li>
                <Link href="/careers" className="text-fg-muted transition-colors hover:text-fg">
                  Careers
                </Link>
              </li>
            </ul>
          </div>

          <div>
            <p className="eyebrow text-fg-subtle">Legal</p>
            <ul className="mt-4 space-y-2.5 text-sm">
              {site.legal.map((l) => (
                <li key={l.href}>
                  <Link href={l.href} className="text-fg-muted transition-colors hover:text-fg">
                    {l.label}
                  </Link>
                </li>
              ))}
              <li>
                <Link href={site.contactPath} className="text-fg-muted transition-colors hover:text-fg">
                  Contact
                </Link>
              </li>
            </ul>
          </div>
        </div>

        {copy.freeUse ? (
          <p className="mt-14 text-xs leading-relaxed text-fg-subtle">
            {copy.freeUse.headline}. {copy.freeUse.body}{" "}
            <Link href={site.contactPath} className="underline underline-offset-2 hover:text-fg">
              Give feedback
            </Link>
          </p>
        ) : null}
        <div className={`${copy.freeUse ? "mt-6" : "mt-14"} flex flex-col gap-3 border-t border-line pt-6 text-xs text-fg-subtle sm:flex-row sm:items-center sm:justify-between`}>
          <p>© {new Date().getFullYear()} {site.legalName}. All rights reserved.</p>
          <p className="max-w-xl">
            Not an offer of securities. Build-progress figures are from each product&apos;s own engineering trackers as of {progressAsOf}. See the{" "}
            <Link href="/disclaimer" className="underline underline-offset-2 hover:text-fg">
              Investor Disclaimer
            </Link>
            .
          </p>
        </div>
      </div>
    </footer>
  );
}
