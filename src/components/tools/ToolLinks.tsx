import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { bySlug, toolPath } from "@/content/tools";

export function ToolLinks({ slugs, className = "" }: { slugs: string[]; className?: string }) {
  return (
    <ul className={`tool-links ${className}`}>
      {slugs.map(bySlug).map((t) => (
        <li key={t.slug}>
          <Link href={toolPath(t.slug)}>
            <span>
              <b>{t.name}</b>
              <small>{t.blurb}</small>
            </span>
            <ArrowRight className="size-5 shrink-0" aria-hidden />
          </Link>
        </li>
      ))}
    </ul>
  );
}
