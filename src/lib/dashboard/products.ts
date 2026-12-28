import { getStartups, publicSlug } from "@/lib/content/load";
import { waysOfWise } from "@/content/ways-of-wise";
import { APP_TABS } from "./menu";
import { apps } from "./registry";
import { site } from "@/content/site";

export type DashProduct = { slug: string; name: string; oneLiner: string | null };

/**
 * The products in dashboard order, named from the site's copy. The dashboard must still work if
 * that read fails, so a product then falls back to its name in the menu rather than taking the page down.
 * The Ways of the Wise has no `startup` document; its words are in this repo.
 */
export async function dashProducts(): Promise<DashProduct[]> {
  const list = await getStartups().catch((e: unknown) => {
    console.error("[dashboard] product names unavailable:", e instanceof Error ? e.message : e);
    return null;
  });
  return apps.map((a) => {
    const s = a.slug === waysOfWise.slug ? waysOfWise : list?.find((x) => x.slug === publicSlug(a.slug));
    return { slug: a.slug, name: s?.name ?? APP_TABS.find((t) => t.slug === a.slug)?.name ?? a.slug, oneLiner: s?.oneLiner ?? null };
  });
}

/** WonderApps itself, which has a dashboard page (how this site is used) but isn't one of the products. */
export const siteProduct: DashProduct = { slug: "wonderapps", name: site.name, oneLiner: "How people find and use wonderapps.biz and its free tools." };

export const namesOf = (products: DashProduct[]): Record<string, string> => Object.fromEntries([siteProduct, ...products].map((p) => [p.slug, p.name]));
