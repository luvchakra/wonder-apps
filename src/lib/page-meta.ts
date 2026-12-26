import type { Metadata } from "next";
import { site } from "@/content/site";

/** A public page's title, description and own address, for search engines and for previews of a shared link. */
export function pageMeta({ title, description, path, image = "/opengraph-image" }: { title: string; description: string; path: string; image?: string }): Metadata {
  const full = `${title} · ${site.name}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { title: full, description, url: path, siteName: site.name, type: "website", images: [{ url: image }] },
    twitter: { card: "summary_large_image", title: full, description, images: [image] },
  };
}
