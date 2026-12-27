import type { MetadataRoute } from "next";
import { site } from "@/content/site";
import { toolPath, tools } from "@/content/tools";
import { waysOfWise } from "@/content/ways-of-wise";
import { getLegalDocs, getStartups } from "@/lib/content/load";

/** Addresses only: Google ignores priorities, and trusts a last-changed date only when it is accurate. */
export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [startups, legalDocs] = await Promise.all([getStartups(), getLegalDocs()]);
  return [
    { url: site.url },
    { url: `${site.url}/contact` },
    { url: `${site.url}/decks` },
    { url: `${site.url}/appstracker` },
    { url: `${site.url}/careers` },
    ...tools.map((t) => ({ url: `${site.url}${toolPath(t.slug)}` })),
    ...[...startups, waysOfWise].map((s) => ({ url: `${site.url}/startups/${s.slug}` })),
    ...legalDocs.map((d) => ({ url: `${site.url}/${d.slug}` })),
  ];
}
