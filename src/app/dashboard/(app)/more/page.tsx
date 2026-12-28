import type { Metadata } from "next";
import Link from "next/link";
import { PageHead } from "@/components/dashboard/PageHead";
import { MORE } from "@/lib/dashboard/menu";
import { requireSession } from "@/lib/dashboard/session";

export const metadata: Metadata = { title: "More pages" };

/** What was taken off the menu, still one tap away. */
export default async function MorePage() {
  await requireSession();
  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="More pages" note="Taken off the menu because they are rarely needed. Nothing in them was deleted." />
      <ul className="dash-card px-5">
        {MORE.map((p) => (
          <li key={p.href} className="border-t first:border-t-0" style={{ borderColor: "var(--d-line)" }}>
            <Link href={p.href} className="block py-3.5">
              <span className="block text-sm font-medium underline underline-offset-2" style={{ color: "#fff" }}>{p.label}</span>
              <span className="mt-0.5 block text-xs" style={{ color: "var(--d-ink-3)" }}>{p.about}</span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
