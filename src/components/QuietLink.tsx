"use client";

import Link from "next/link";
import { useState, type ComponentProps } from "react";

/**
 * A link that fetches its page ahead only once someone points at it, touches it or tabs to it. Next's own Link does so for every
 * link on the screen, and a page here has dozens: each visit then asked the server for most of the site.
 * Use this one on public pages.
 */
export default function QuietLink({ onPointerEnter, onTouchStart, onFocus, ...props }: ComponentProps<typeof Link>) {
  const [wanted, setWanted] = useState(false);
  return (
    <Link
      {...props}
      prefetch={wanted ? null : false}
      onPointerEnter={(e) => (setWanted(true), onPointerEnter?.(e))}
      onTouchStart={(e) => (setWanted(true), onTouchStart?.(e))}
      onFocus={(e) => (setWanted(true), onFocus?.(e))}
    />
  );
}
