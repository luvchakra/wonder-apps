import type { ReactNode } from "react";
import Link from "@/components/QuietLink";
import type { PortfolioApp } from "@/content/ways-of-wise";

/** Links an app on the portfolio page to its deep dive, or to its own site when it has none. */
export function AppLink({ app, className, children }: { app: Pick<PortfolioApp, "slug" | "url" | "deepDive">; className?: string; children: ReactNode }) {
  return app.deepDive ? (
    <Link href={`/startups/${app.slug}`} className={className}>
      {children}
    </Link>
  ) : (
    <a href={app.url} target="_blank" rel="noopener" className={className}>
      {children}
    </a>
  );
}
