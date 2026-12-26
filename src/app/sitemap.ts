import type { MetadataRoute } from "next";
import { site } from "@/content/site";
import { toolPath, tools } from "@/content/tools";
import { getLegalDocs, getStartups } from "@/lib/content/load";

export default async function sitemap(): Promise<MetadataRoute.Sitemap> {
  const [startups, legalDocs] = await Promise.all([getStartups(), getLegalDocs()]);
  const now = new Date();
  return [
    { url: site.url, lastModified: now, priority: 1 },
    { url: `${site.url}/contact`, lastModified: now, priority: 0.8 },
    { url: `${site.url}/decks`, lastModified: now, priority: 0.8 },
    { url: `${site.url}/appstracker`, lastModified: now, priority: 0.6 },
    { url: `${site.url}/careers`, lastModified: now, priority: 0.6 },
    ...tools.map((t) => ({ url: `${site.url}${toolPath(t.slug)}`, lastModified: now, priority: 0.9 })),
    ...startups.map((s) => ({ url: `${site.url}/startups/${s.slug}`, lastModified: now, priority: 0.9 })),
    ...legalDocs.map((d) => ({ url: `${site.url}/${d.slug}`, lastModified: now, priority: 0.3 })),
  ];
}
