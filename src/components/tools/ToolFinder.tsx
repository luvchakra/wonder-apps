"use client";

import { useEffect, useState, type ReactNode } from "react";
import { flushSync } from "react-dom";
import { useRouter } from "next/navigation";
import { Search } from "lucide-react";
import { toolPath } from "@/content/tools";
import { searchTools } from "@/lib/tools/search";
import { ToolLinks } from "./ToolLinks";

/** Sent by the category ribbon: its categories exist only while nothing is searched. */
export const SHOW_ALL_TOOLS = "tools:show-all";

/**
 * The home page: a search box over every tool, narrowed as you type. `intro` goes between the
 * two, and `children` is the full list shown until something is typed.
 * The box has no `name`, so even without JavaScript the words never reach an address.
 */
export function ToolFinder({ intro, children }: { intro: ReactNode; children: ReactNode }) {
  const router = useRouter();
  const [query, setQuery] = useState("");
  useEffect(() => {
    const showAll = () => flushSync(() => setQuery(""));
    window.addEventListener(SHOW_ALL_TOOLS, showAll);
    return () => window.removeEventListener(SHOW_ALL_TOOLS, showAll);
  }, []);
  const result = query.trim() ? searchTools(query) : null;
  const count = result?.found.length ?? 0;
  return (
    <>
      <form
        role="search"
        className="tool-search"
        onSubmit={(e) => {
          e.preventDefault();
          if (result) router.push(toolPath(result.found[0].slug));
        }}
      >
        <Search className="size-5 shrink-0" aria-hidden />
        <input
          type="search"
          aria-label="Search the tools"
          placeholder="What do you need to do?"
          autoComplete="off"
          enterKeyHint="go"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onKeyDown={(e) => e.key === "Escape" && setQuery("")}
        />
      </form>
      {intro}
      <p role="status" className={result ? "mt-4 font-medium" : "sr-only"}>
        {!result ? "" : result.exact ? `${count} ${count === 1 ? "tool" : "tools"} found` : "No exact match. These are the closest:"}
      </p>
      {result ? <ToolLinks slugs={result.found.map((t) => t.slug)} className="tool-links-cols mt-4" /> : children}
    </>
  );
}
