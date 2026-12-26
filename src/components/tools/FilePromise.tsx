import { LockKeyhole } from "lucide-react";

/**
 * What happens to a visitor's file, said beside every file picker. It covers the tools only: the contact
 * form does send something. `e2e/tools.spec.ts` checks that it stays true.
 */
export function FilePromise({ short = false, className = "" }: { short?: boolean; className?: string }) {
  return (
    <p className={`flex max-w-2xl leading-snug text-fg-muted ${short ? "gap-1.5 text-sm" : "gap-2.5 text-[15px]"} ${className}`}>
      <LockKeyhole className="mt-0.5 size-4 shrink-0" aria-hidden />
      <span>
        <b className="font-semibold text-fg">Your files stay on your device.</b>{" "}
        {short ? "We never keep them." : "We never receive or keep them, or anything you type into a tool. The page clears it all when you close it."}
      </span>
    </p>
  );
}
