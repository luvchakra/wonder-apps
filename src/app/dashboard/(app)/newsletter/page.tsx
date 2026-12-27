import type { Metadata } from "next";
import Link from "next/link";
import { Download, X } from "lucide-react";
import { SendButtons } from "@/components/dashboard/SendButtons";
import { PageHead } from "@/components/dashboard/PageHead";
import { Card } from "@/components/dashboard/parts";
import { dashboardConfig } from "@/lib/dashboard/config";
import { compose, PERIODS, parsePeriod } from "@/lib/dashboard/newsletter-run";
import { requireSession } from "@/lib/dashboard/session";
import { mailConfigured } from "@/lib/mailer";
import { routesFor } from "@/lib/emails/store";

export const metadata: Metadata = { title: "Newsletter" };
export const dynamic = "force-dynamic";

/** Next occurrence of the cron schedule in vercel.json (UTC), shown in the founder's time zone. */
function nextRun(kind: "weekly" | "monthly", tz: string) {
  const now = new Date();
  const at = (y: number, m: number, d: number, h: number, min: number) => new Date(Date.UTC(y, m, d, h, min));
  let t: Date;
  if (kind === "weekly") {
    t = at(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate(), 3, 30);
    while (t.getUTCDay() !== 1 || t <= now) t = new Date(t.getTime() + 86_400_000);
  } else {
    t = at(now.getUTCFullYear(), now.getUTCMonth(), 1, 3, 45);
    if (t <= now) t = at(now.getUTCFullYear(), now.getUTCMonth() + 1, 1, 3, 45);
  }
  return new Intl.DateTimeFormat("en-GB", { timeZone: tz, weekday: "short", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(t);
}

export default async function NewsletterPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  await requireSession();
  const period = parsePeriod((await searchParams).period);
  const { n, empty } = await compose(period);
  const cadence = dashboardConfig.cadence();
  const kind = period === "monthly" ? "monthly" : "weekly";
  const recipients = (await routesFor(kind))[kind].to;
  const tz = dashboardConfig.timeZone();
  const missing = [
    { ok: !empty, label: "No stored numbers for this period yet", env: "They are collected every few hours, and before a send if today's are missing" },
    { ok: mailConfigured(), label: "Email isn't set up", env: "SMTP_PASS is missing" },
    { ok: (process.env.CRON_SECRET ?? "").length >= 16, label: "The schedule can't run", env: "CRON_SECRET is missing" },
    { ok: recipients.length > 0, label: "Nobody receives it", env: "Add an address under Addresses" },
  ].filter((c) => !c.ok);

  return (
    <div className="grid grid-cols-1 gap-6">
      <PageHead title="Newsletter" note={(["weekly", "monthly"] as const).map((k) => `${k === "weekly" ? "Weekly" : "Monthly"}: ${cadence.has(k) ? `next ${nextRun(k, tz)}` : "off"}`).join(" · ")} />

      {missing.length ? (
        <Card title="Not ready to send">
          <ul className="grid grid-cols-1 gap-2 text-sm">
            {missing.map((c) => (
              <li key={c.env} className="flex items-start gap-3" style={{ color: "var(--d-ink-2)" }}>
                <X className="mt-0.5 size-4 shrink-0" style={{ color: "#e66767" }} aria-hidden /> {c.label}. {c.env}.
              </li>
            ))}
          </ul>
        </Card>
      ) : null}
      <div>
        <div className="grid grid-cols-1 gap-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div role="tablist" aria-label="Period" className="inline-flex flex-wrap gap-1 rounded-full p-1" style={{ background: "rgba(255,255,255,0.06)" }}>
              {PERIODS.map((p) => (
                <Link key={p.key} href={`/dashboard/newsletter?period=${p.key}`} role="tab" aria-selected={p.key === period} title={p.hint} className="rounded-full px-3.5 py-1.5 text-xs font-medium" style={{ background: p.key === period ? "#fff" : "transparent", color: p.key === period ? "#0c0c0e" : "#c3c2b7" }}>
                  {p.label}
                </Link>
              ))}
            </div>
            <a href={`/api/dashboard/newsletter/preview?period=${period}&download=1`} className="inline-flex items-center gap-1.5 text-xs underline-offset-4 hover:underline" style={{ color: "#c3c2b7" }}>
              <Download className="size-3.5" /> Download HTML
            </a>
          </div>

          <div className="dash-card overflow-hidden p-0">
            <div className="border-b px-5 py-3 text-xs" style={{ borderColor: "var(--d-line)", color: "#8c8b84" }}>
              <span style={{ color: "#c3c2b7" }}>Subject</span> · <span style={{ color: "#fff" }}>{n.subject}</span>
            </div>
            <iframe title="Newsletter preview" srcDoc={n.html} sandbox="" className="block h-[820px] w-full border-0" style={{ background: "#f2f2f4" }} />
          </div>
          <SendButtons period={period} recipientCount={recipients.length} />
        </div>

      </div>
    </div>
  );
}
