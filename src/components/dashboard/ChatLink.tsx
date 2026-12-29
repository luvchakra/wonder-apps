import { MessageCircle } from "lucide-react";

/** Opens the Claude chat where an answer is wanted. Without an address there is no link. `about` tells links in a list apart. */
export function ChatLink({ href, about, short }: { href?: string; about: string; short?: boolean }) {
  if (!href) return null;
  return (
    <a href={href} target="_blank" rel="noreferrer" aria-label={`Open the chat: ${about}`} className="inline-flex min-h-11 shrink-0 items-center gap-1.5 text-sm underline underline-offset-2" style={{ color: "#ffd479" }}>
      <MessageCircle className="size-4 shrink-0" aria-hidden />{short ? "Chat" : "Open the chat"}
    </a>
  );
}
