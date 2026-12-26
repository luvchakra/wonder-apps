import { ticketNumber } from "@/lib/plans/tickets";
import { APPS, broke, changeNumber, changePath, resultText, STAGE, type ChangeRow } from "./model";

/** The email sent when a change needs the founder's answer, the pipeline stopped, or browser tests beside a release failed. Nothing else is emailed. */
export type AlertKind = "held" | "stopped" | "live" | "late";
export type AlertEmail = { subject: string; html: string; text: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function alertKind(c: ChangeRow): AlertKind | null {
  if (c.state === "held") return "held";
  if (c.state !== "failed") return null;
  return broke(c) === "live" ? "live" : "stopped";
}

/** Browser tests that ran beside the release failed. They didn't stop it, so visitors may have the fault. */
export function lateWords(c: ChangeRow): { what: string; steps: string[] } {
  if (c.state !== "live") return { what: "The browser tests beside this release failed. They don't stop it, so it can still go live.", steps: ["Read what failed below.", c.state === "held" ? "If it matters, reject the change request, which is waiting for your answer." : "If it is broken once it is live, open the change request and press Roll back.", "Say “chase” in the project chat to have it fixed first."] };
  return { what: "It is live, and the browser tests that ran beside the release failed. They don't stop a release. Visitors may see a problem.", steps: ["Read what failed below, and try that part of the live site.", "If it is broken, open the change request and press Roll back. It takes a few seconds.", "Say “chase” in the project chat to have it fixed first."] };
}

/** What happened and what to do, in the same words on the page and in the email. */
export function alertWords(c: ChangeRow): { what: string; steps: string[] } {
  const stage = broke(c);
  if (c.state === "held") {
    const steps = c.check.split("\n").map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim()).filter(Boolean);
    return { what: "Its tests passed. It is waiting because it needs your eye before it goes live.", steps: [...(steps.length ? steps : ["Read the reasons below, and open the new version to look at it."]), "Press Approve or Reject on the change request."] };
  }
  if (stage === "live")
    return {
      what: "It went live, and then a test of the live site failed. Visitors may see a problem.",
      steps: ["Open the live site and check that it works.", ...(c.kind === "change" ? ["If it is broken, open the change request and press Roll back. It takes a few seconds."] : []), ...(c.kind === "change" && c.rollback ? ["If this portal doesn't open, use the Earlier versions link: press the three dots beside the version before this one, then Instant Rollback."] : []), "Say “chase” in the project chat to have it fixed first."],
    };
  if (c.kind === "rollback") return { what: "The rollback didn't finish. The live site may still show the version you wanted to leave.", steps: ["Open the live site and check it.", "Read why it stopped, then press Roll back again.", "Say “chase” in the project chat if it stops again."] };
  return { what: `It stopped at ${stage ? STAGE[stage].label : "the pipeline"}. The live site was not changed.`, steps: ["You don't need to test anything. Claude has to fix this.", "Say “chase” in the project chat if you want it picked up now."] };
}

export function buildAlert(c: ChangeRow, kind: AlertKind, origin: string): AlertEmail {
  const app = APPS[c.app];
  const n = changeNumber(c.id);
  const { what, steps } = kind === "late" ? lateWords(c) : alertWords(c);
  const heading = { held: `${n} needs your answer`, stopped: `${n} stopped`, live: `${n}: the live site may have a problem`, late: `${n}: browser tests failed` }[kind];
  const stage = broke(c);
  const failed = kind === "late" ? c.late : stage ? c.stages[stage] : undefined;
  const failures = (failed?.suites ?? []).flatMap((s) => s.problems.map((p) => p.title)).slice(0, 8);
  const page = `${origin}${changePath(c.id)}`;
  const tickets = c.tickets.map((t) => ({ label: ticketNumber(t), url: `${origin}/dashboard/tickets/${ticketNumber(t)}` }));
  const links = [
    ...(kind === "held" && c.candidate ? [{ label: "Open the new version", url: c.candidate }] : []),
    ...(c.liveUrl ? [{ label: "Open the live site", url: c.liveUrl }] : []),
    ...(kind === "late" && c.late?.run ? [{ label: "Full test run", url: c.late.run }] : []),
    ...(kind === "live" && c.rollback ? [{ label: "Earlier versions", url: c.rollback }] : []),
  ];
  const results = (["checks", "test", "candidate"] as const).flatMap((s) => (c.stages[s]?.suites?.length ? [`${STAGE[s].label}: ${resultText(c.stages[s].suites)}`] : []));
  const lists: [string, string[]][] = [
    ["What to do", steps],
    ["Why it needs you", kind === "held" ? c.reasons.map((r) => r.text) : []],
    ["What failed", [...(failed?.note ? [failed.note] : []), ...failures]],
    ["Test results", results],
  ];
  const shown = lists.filter(([, l]) => l.length);
  const button = kind === "held" ? "Read it and answer" : (kind === "live" || (kind === "late" && c.state === "live")) && c.kind === "change" ? "Open it to roll back" : "Open the change request";
  return {
    subject: `${app}: ${heading}${tickets.length ? ` (${tickets.slice(0, 3).map((t) => t.label).join(", ")})` : ""}`,
    text: [
      `${app}: ${heading}`,
      c.title,
      what,
      ...shown.map(([h, l]) => `${h}:\n${l.map((x, i) => (h === "What to do" ? `${i + 1}. ${x}` : `- ${x}`)).join("\n")}`),
      ...(tickets.length ? [`Tickets:\n${tickets.map((t) => `- ${t.label}: ${t.url}`).join("\n")}`] : []),
      ...links.map((l) => `${l.label}: ${l.url}`),
      `${button}: ${page}`,
    ].join("\n\n"),
    html: `<div style="font-family:-apple-system,Segoe UI,Helvetica,Arial,sans-serif;max-width:560px;margin:0 auto;padding:28px 24px;color:#111">
<p style="font-size:14px;color:#6e6e73;margin:0 0 10px">${esc(app)}</p>
<h1 style="font-size:22px;margin:0 0 8px">${esc(heading)}</h1>
<p style="font-size:16px;margin:0 0 14px"><strong>${esc(c.title)}</strong></p>
<p style="font-size:15px;line-height:1.5;color:#333;margin:0 0 18px">${esc(what)}</p>
${shown.map(([h, l]) => `<h2 style="font-size:15px;margin:18px 0 6px">${h}</h2><${h === "What to do" ? "ol" : "ul"} style="font-size:15px;line-height:1.5;color:#333;padding-left:20px;margin:0">${l.map((x) => `<li>${esc(x)}</li>`).join("")}</${h === "What to do" ? "ol" : "ul"}>`).join("\n")}
${tickets.length ? `<h2 style="font-size:15px;margin:18px 0 6px">Tickets</h2><p style="font-size:15px;margin:0">${tickets.map((t) => `<a href="${esc(t.url)}" style="color:#0a58ca">${esc(t.label)}</a>`).join(", ")}</p>` : ""}
<p style="margin:26px 0 14px"><a href="${esc(page)}" style="display:inline-block;background:#111;color:#fff;text-decoration:none;font-weight:600;font-size:15px;padding:13px 22px;border-radius:999px">${esc(button)}</a></p>
<p style="font-size:14px;margin:0">${links.map((l) => `<a href="${esc(l.url)}" style="color:#0a58ca">${esc(l.label)}</a>`).join(" &nbsp; ")}</p>
</div>`,
  };
}
