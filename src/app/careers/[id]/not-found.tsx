import { CareersShell, Notice } from "@/components/careers/parts";

/** A job that closed or never existed: the same words as before, with a "not found" status for search engines. */
export default function JobNotFound() {
  return (
    <CareersShell narrow>
      <Notice title="This position is no longer open" action={{ href: "/careers", label: "See open positions" }} />
    </CareersShell>
  );
}
