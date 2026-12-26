import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { MarketingPage, VIEWS, type View } from "@/components/dashboard/marketing/page";
import { requireSession } from "@/lib/dashboard/session";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ view: string }>; searchParams: Promise<Record<string, string | string[] | undefined>> };

const known = (v: string): v is Exclude<View, "overview"> => v !== "overview" && Object.hasOwn(VIEWS, v);

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { view } = await params;
  return { title: known(view) ? `${VIEWS[view].title.replace(".", "")}, marketing` : "Marketing" };
}

export default async function Page({ params, searchParams }: Props) {
  await requireSession();
  const { view } = await params;
  if (!known(view)) notFound();
  return <MarketingPage view={view} searchParams={searchParams} />;
}
