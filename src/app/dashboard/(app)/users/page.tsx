import type { Metadata } from "next";
import { PageHead } from "@/components/dashboard/PageHead";
import { UsersList } from "@/components/dashboard/UsersList";
import { parseRange } from "@/lib/dashboard/load";
import { APP_TABS, appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";
import { SHOWS } from "@/lib/dashboard/users-list";

export const metadata: Metadata = { title: "Users" };
export const dynamic = "force-dynamic";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ app?: string | string[]; show?: string; range?: string }> }) {
  await requireSession();
  const sp = await searchParams;
  const tab = appTab(sp.app);
  const start = { show: SHOWS.find((s) => s === sp.show) ?? "all", range: parseRange(sp.range).key };
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="Users" note="Read from the apps as you look, never stored here. Our own and test accounts are left out." />
      <UsersList key={`${tab?.slug} ${start.show} ${start.range}`} start={start} only={tab?.slug ?? null} apps={APP_TABS.map((t) => ({ slug: t.slug, name: t.name, mark: t.mark, href: `/dashboard/users?app=${t.plan}` }))} />
    </div>
  );
}
