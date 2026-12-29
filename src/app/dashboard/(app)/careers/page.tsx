import type { Metadata } from "next";
import { PageHead } from "@/components/dashboard/PageHead";
import { CareersKeyForm } from "@/components/dashboard/CareersKeyForm";
import { keyStatus } from "@/lib/careers/key";
import { requireSession } from "@/lib/dashboard/session";

export const metadata: Metadata = { title: "Careers" };
export const dynamic = "force-dynamic";

/** Where an admin pastes the WonderWorks career-site key. The page only ever receives the mask. */
export default async function CareersSettingsPage() {
  await requireSession();
  const status = await keyStatus();
  return (
    <div className="grid grid-cols-1 gap-8">
      <PageHead title="Careers" note={<>The key that connects /careers to WonderWorks. Get it there under Hiring, Jobs, Career sites, &quot;On our own website&quot;; it is shown once.</>} />
      <CareersKeyForm initial={status} />
    </div>
  );
}
