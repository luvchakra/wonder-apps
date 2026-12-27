import type { SocialAccount } from "@/lib/content/schema";

const ICONS = {
  youtube: (
    <>
      <rect x="2" y="5" width="20" height="14" rx="4" />
      <path d="m10 9 5 3-5 3z" fill="currentColor" />
    </>
  ),
  instagram: (
    <>
      <rect x="3" y="3" width="18" height="18" rx="5" />
      <circle cx="12" cy="12" r="4" />
      <circle cx="17" cy="7" r="0.6" fill="currentColor" />
    </>
  ),
};
const NAMES = { youtube: "YouTube", instagram: "Instagram" };

const LOOKS = {
  /** Beside other text. */
  quiet: "gap-2 text-fg-muted transition-colors hover:text-fg",
  /** On a thin advert: the icons alone, each still easy to tap. */
  icons: "min-w-11 justify-center rounded-lg text-fg-muted transition-colors hover:text-fg",
};

/** An app's own channels. They come from the portal's Marketing menu, so one that isn't set up yet isn't shown. */
export function SocialLinks({ name, accounts, look = "quiet", className = "" }: { name: string; accounts: SocialAccount[]; look?: keyof typeof LOOKS; className?: string }) {
  if (!accounts.length) return null;
  return (
    <ul className={`flex text-sm ${look === "icons" ? "" : "flex-wrap gap-x-5"} ${className}`}>
      {accounts.map((a) => (
        <li key={a.platform}>
          <a
            href={a.url}
            target="_blank"
            rel="noopener"
            aria-label={`${name} on ${NAMES[a.platform]}: @${a.handle}`}
            className={`inline-flex min-h-11 items-center ${LOOKS[look]}`}
          >
            <svg viewBox="0 0 24 24" className="size-5 shrink-0" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinejoin="round" aria-hidden>
              {ICONS[a.platform]}
            </svg>
            {look === "icons" ? null : `@${a.handle}`}
          </a>
        </li>
      ))}
    </ul>
  );
}
