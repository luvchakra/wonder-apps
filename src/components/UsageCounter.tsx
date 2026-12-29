"use client";

import { useEffect } from "react";
import { usePathname } from "next/navigation";
import { countLink, countView, watchForPerson } from "@/lib/usage/client";

/** Counts page views and clicks to our apps as daily totals. What is sent: src/lib/usage/client.ts. */
export function UsageCounter() {
  const path = usePathname();
  useEffect(() => {
    // A page the browser loads ahead of time counts only once it is shown.
    const doc = document as Document & { prerendering?: boolean };
    const count = () => countView(path);
    if (!doc.prerendering) return count();
    doc.addEventListener("prerenderingchange", count, { once: true });
    return () => doc.removeEventListener("prerenderingchange", count);
  }, [path]);
  useEffect(watchForPerson, []);
  useEffect(() => {
    const click = (e: MouseEvent) => {
      if (e.button > 1) return;
      const link = (e.target as Element | null)?.closest?.("a[href]");
      if (link) countLink((link as HTMLAnchorElement).href);
    };
    document.addEventListener("click", click, true);
    document.addEventListener("auxclick", click, true);
    return () => {
      document.removeEventListener("click", click, true);
      document.removeEventListener("auxclick", click, true);
    };
  }, []);
  return null;
}
