"use client";

import { ChevronLeft } from "lucide-react";
import { useRouter } from "next/navigation";
import { HOME_RESTORE_KEY } from "./ScrollMemory";

/**
 * Returns the reader to the main WonderApps page, at the spot they left it.
 * Used in the nav bar and above the footer. The main page and the portfolio hide it with CSS (`[data-home]` and `[data-no-back]`
 * in globals.css), not by checking the pathname: when hosting re-renders the main page, the server's
 * pathname isn't "/", so the check put the button in that page and broke its hydration.
 */
export function BackToMain({ variant = "nav", onNavigate }: { variant?: "nav" | "footer"; onNavigate?: () => void }) {
  const router = useRouter();

  const go = () => {
    try {
      window.sessionStorage.setItem(HOME_RESTORE_KEY, "1");
    } catch {
      /* they simply land at the top */
    }
    onNavigate?.();
    router.push("/");
  };

  const cls =
    variant === "nav"
      ? "back-to-main inline-flex h-9 items-center gap-1 rounded-full bg-[var(--tool)] pl-2 pr-3.5 text-sm font-semibold text-[var(--tool-ink)] transition-colors hover:bg-[var(--tool-deep)]"
      : "back-to-main inline-flex h-11 items-center gap-1.5 rounded-full bg-fg pl-3 pr-5 text-sm font-medium text-bg transition-opacity hover:opacity-85";

  return (
    <button type="button" onClick={go} className={cls} aria-label={variant === "nav" ? "Back to the WonderApps main page" : undefined}>
      <ChevronLeft className="size-4" />
      {variant === "nav" ? "Back" : "Back to WonderApps"}
    </button>
  );
}
