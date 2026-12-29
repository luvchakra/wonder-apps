import type { Metadata } from "next";
import { PageHead } from "@/components/dashboard/PageHead";
import { UsersList } from "@/components/dashboard/UsersList";
import { APP_TABS, appTab } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";

export const metadata: Metadata = { title: "Users" };
export const dynamic = "force-dynamic";

export default async function UsersPage({ searchParams }: { searchParams: Promise<{ app?: string | string[] }> }) {
  await requireSession();
  const tab = appTab((await searchParams).app);
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="Users" note="Read from the apps as you look, never stored here. Our own and test accounts are left out." />
      <UsersList key={tab?.slug ?? "all"} only={tab?.slug ?? null} apps={APP_TABS.map((t) => ({ slug: t.slug, name: t.name, mark: t.mark, href: `/dashboard/users?app=${t.plan}` }))} />
    </div>
  );
}
