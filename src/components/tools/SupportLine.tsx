import { getSiteCopy } from "@/lib/content/load";

/**
 * One quiet line for visitors who want to support the free tools. Its words and address are `support` in the
 * `site/main` document; without it nothing is shown. The payment happens on the payment company's own page.
 */
export async function SupportLine({ className = "" }: { className?: string }) {
  const { support } = await getSiteCopy();
  if (!support) return null;
  return (
    <p className={`text-sm text-fg-muted ${className}`}>
      {support.text}{" "}
      <a href={support.url} target="_blank" rel="noopener noreferrer" className="inline-block py-1 underline underline-offset-4 hover:text-fg">
        {support.label}
      </a>
    </p>
  );
}
