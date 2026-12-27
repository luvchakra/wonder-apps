import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { AppPage } from "@/components/AppPage";
import { appPages, inShowOrder } from "@/content/app-pages";
import { waysOfWise } from "@/content/ways-of-wise";
import { getSocialAccounts, getStartups } from "@/lib/content/load";
import { pageMeta } from "@/lib/page-meta";

type Params = { slug: string };

export const dynamicParams = false;

const getApps = async () => inShowOrder([...(await getStartups()), waysOfWise]);

export async function generateStaticParams(): Promise<Params[]> {
  return (await getApps()).map((a) => ({ slug: a.slug }));
}

export async function generateMetadata({ params }: { params: Promise<Params> }): Promise<Metadata> {
  const { slug } = await params;
  const app = (await getApps()).find((a) => a.slug === slug);
  if (!app) return {};
  return pageMeta({ title: `${app.name}: ${app.tagline}`, description: appPages[slug].lede, path: `/startups/${slug}`, image: app.screens[0].src });
}

export default async function Page({ params }: { params: Promise<Params> }) {
  const { slug } = await params;
  const [apps, social] = await Promise.all([getApps(), getSocialAccounts()]);
  const app = apps.find((a) => a.slug === slug);
  const copy = appPages[slug];
  if (!app || !copy) notFound();
  return <AppPage app={app} copy={copy} accounts={social.filter((a) => a.app === slug)} others={apps.filter((a) => a !== app)} />;
}
