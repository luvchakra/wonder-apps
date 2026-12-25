import Link from "next/link";
import { ArrowRight, Gift } from "lucide-react";
import type { SiteCopy } from "@/lib/content/schema";

/** "Free to use until …", with a way to send feedback. The words are `freeUse` in the site copy; without them nothing shows. */
export function FreeUseNotice({ copy, slug, className = "" }: { copy: SiteCopy["freeUse"]; slug?: string; className?: string }) {
  if (!copy) return null;
  return (
    <aside id="free-use" aria-label="Free to use" className={`mx-auto max-w-2xl scroll-mt-[calc(var(--nav-h)+2rem)] rounded-3xl border border-line bg-fg/[0.07] px-6 py-5 text-center ${className}`}>
      <p className="flex items-center justify-center gap-2.5 text-lg font-semibold tracking-tight sm:text-xl">
        <Gift className="size-5 shrink-0" aria-hidden /> {copy.headline}
      </p>
      <p className="mt-2 text-[15px] leading-relaxed text-fg-muted">
        {copy.body}{" "}
        <Link href={slug ? `/contact?interest=${slug}` : "/contact"} className="inline-flex items-center gap-1 font-medium text-fg underline underline-offset-4">
          Give feedback <ArrowRight className="size-3.5" aria-hidden />
        </Link>
      </p>
    </aside>
  );
}
