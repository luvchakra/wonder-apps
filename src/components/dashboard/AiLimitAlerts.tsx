import Link from "next/link";
import { AlertTriangle } from "lucide-react";
import { aiLimitAlerts } from "@/lib/dashboard/ai-limit";
import { dashboardConfig } from "@/lib/dashboard/config";
import { formatValue } from "@/lib/dashboard/format";
import { dashProducts, namesOf } from "@/lib/dashboard/products";
import { readPeriod } from "@/lib/dashboard/store";
import { asOfLabel } from "./StoreNotice";

/** On every dashboard page while a product's monthly AI limit is used up, from the last stored numbers. */
export async function AiLimitAlerts() {
  const tz = dashboardConfig.timeZone();
  const alerts = aiLimitAlerts((await readPeriod("7d")).snaps, tz);
  if (!alerts.length) return null;
  const names = namesOf(await dashProducts());
  return (
    <section aria-label="AI spending alerts" className="mb-6 grid grid-cols-1 gap-3">
      {alerts.map((a) => (
        <p key={a.slug} className="flex items-start gap-3 rounded-2xl px-4 py-3 text-sm" style={{ background: "rgba(230,103,103,0.1)", color: "#f1c3c3" }}>
          <AlertTriangle className="mt-0.5 size-4 shrink-0" style={{ color: "#e66767" }} aria-hidden />
          <span>
            <Link href={`/dashboard/${a.slug}`} className="font-semibold underline-offset-2 hover:underline" style={{ color: "#fff" }}>
              {names[a.slug] ?? a.slug} has reached its monthly AI limit
            </Link>
            <span className="block">
              {a.spent != null && a.limit != null ? `${formatValue(a.spent, "usd")} spent of the ${formatValue(a.limit, "usd")} limit. ` : ""}
              As of {asOfLabel(a.asOf, tz)}.
            </span>
          </span>
        </p>
      ))}
    </section>
  );
}
