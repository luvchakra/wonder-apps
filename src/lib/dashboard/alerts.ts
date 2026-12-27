import "server-only";
import { countSent, routesFor } from "@/lib/emails/store";
import { sendMail } from "@/lib/mailer";
import { dashboardConfig } from "./config";
import { subjectStamp } from "./window";
import type { CollectResult } from "./store";

/**
 * After the daily collection: if the numbers couldn't be stored, or a connected product
 * couldn't be read (fully or partly), email the address set for it (/dashboard/emails), so a broken day is
 * noticed that day rather than as a stale "as of" date. A product that was never connected
 * (no URL set) is a setup state, not an alert. Returns whether an email was sent.
 */
export async function alertOnProblems(r: CollectResult, names: Record<string, string>, testTo?: string[]): Promise<boolean> {
  const problems: string[] = [];
  if (r.storeError) problems.push(`The numbers were collected but not stored: ${r.storeError}`);
  for (const p of r.products) {
    const name = names[p.slug] ?? p.slug;
    if (p.status === "unreachable") problems.push(`${name}: database unreachable${p.note ? ` (${p.note})` : ""}.`);
    else if (p.status === "partial") problems.push(`${name}: ${p.note ?? "some metrics could not be read."}`);
  }
  return emailProblems({
    problems,
    testTo,
    subject: "WonderApps dashboard: today's collection",
    heading: "Today's collection had problems",
    advice: "The dashboard keeps showing the last stored numbers.",
    retry: "/dashboard",
    messageKey: "dash-alert",
    kind: "collection",
  });
}

/**
 * After the morning progress reading: if a product's public tracker couldn't be read or stored, say so.
 * The public pages keep quoting the last good reading, so nothing on them would show it.
 */
export async function alertOnProgress(results: { slug: string; ok: boolean; error?: string }[], names: Record<string, string>, testTo?: string[]): Promise<boolean> {
  return emailProblems({
    testTo,
    problems: results.filter((r) => !r.ok).map((r) => `${names[r.slug] ?? r.slug}: ${r.error ?? "its progress could not be read."}`),
    subject: "WonderApps progress figures: today's reading",
    heading: "Today's progress reading had problems",
    advice: "The public pages keep showing the last figures that were read.",
    retry: "/dashboard/development",
    messageKey: "progress-alert",
    kind: "progress",
  });
}

async function emailProblems(m: { problems: string[]; testTo?: string[]; subject: string; heading: string; advice: string; retry: string; messageKey: string; kind: "collection" | "progress" }): Promise<boolean> {
  const { problems } = m;
  if (!problems.length) return false;
  const to = m.testTo ?? (await routesFor(m.kind))[m.kind].to;
  if (!to.length) return false;
  const origin = dashboardConfig.origin();
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);
  const sent = await sendMail({
    to,
    subject: `${m.testTo ? "[Test] " : ""}${m.subject} had ${problems.length} problem${problems.length > 1 ? "s" : ""}, ${subjectStamp(new Date(), dashboardConfig.timeZone())}`,
    text: `${m.heading}:\n\n${problems.map((p) => `- ${p}`).join("\n")}\n\n${m.advice} Press Refresh on ${origin}${m.retry} to try again.`,
    html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:520px;margin:0 auto;padding:28px 24px;color:#111">
<p style="font-size:13px;letter-spacing:.2em;text-transform:uppercase;color:#6e6e73;margin:0 0 14px">WonderApps dashboard</p>
<h1 style="font-size:20px;margin:0 0 12px">${m.heading}</h1>
<ul style="font-size:15px;line-height:1.5;color:#333;padding-left:18px">${problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>
<p style="font-size:14px;color:#555">${m.advice} <a href="${esc(origin)}${m.retry}">Open it and press Refresh</a> to try again.</p>
</div>`,
    messageKey: `${m.messageKey}${m.testTo ? "-test" : ""}-${new Date().toISOString().slice(0, 10)}`,
  });
  if (!sent.ok) console.error("[dashboard] alert not sent:", sent.reason);
  else if (!m.testTo) await countSent(m.kind);
  return sent.ok;
}
