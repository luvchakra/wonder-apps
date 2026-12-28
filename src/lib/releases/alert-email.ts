import { ticketNumber } from "@/lib/plans/tickets";
import { APPS, broke, changePath, nameOf, resultText, STAGE, testsHold, waits, type ChangeRow } from "./model";

/** The email sent when a change needs the founder's answer, the pipeline stopped, or something that ran beside a release failed. Nothing else is emailed. */
export type AlertKind = "held" | "stopped" | "live" | "beside" | "slow" | "stuck";
export type AlertEmail = { subject: string; html: string; text: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c] as string);

export function alertKind(c: ChangeRow): AlertKind | null {
  if (waits(c)) return "held";
  if (c.state !== "failed") return null;
  return broke(c) === "live" ? "live" : "stopped";
}

/** Something that runs beside a release failed. It didn't stop it, so visitors may have the fault. */
export function besideWords(c: ChangeRow): { what: string; steps: string[] } {
  const what = [c.late?.status === "failed" && "its automatic tests", c.stages.live?.status === "failed" && "the check of the live site"].filter(Boolean).join(" and ");
  return { what: `It is live, and ${what} failed. They run beside a release and don't stop it. Visitors may see a problem.`, steps: ["Read what failed below, and open the live site to see whether it works.", "If it is broken, open the change request and press Roll back. It takes a few seconds.", "Say “chase” in the project chat to have it fixed first."] };
}

/** Approved, and nothing has carried it out within the time limit. */
const SLOW = { what: "You approved it, but the version hasn't reached the live site. The live site still shows the version before.", steps: ["You don't need to test anything.", "It is tried again every 20 minutes. Say “chase” in the project chat if you want it looked at now."] };

/** GitHub hung during the checks of a pull request, and again on the second try. */
const STUCK = { what: "GitHub hung twice while it was checking this change, so the change is not live. The live site was not changed.", steps: ["You don't need to test anything.", "Say “chase” in the project chat to have it tried again."] };

/** What happened and what to do, in the same words on the page and in the email. */
export function alertWords(c: ChangeRow): { what: string; steps: string[] } {
  const stage = broke(c);
  if (waits(c)) {
    const steps = c.check.split("\n").map((l) => l.replace(/^\s*(?:[-*]|\d+[.)])\s*/, "").trim()).filter(Boolean);
    return { what: c.state === "proposed" ? "It would remove or change stored data, and a rollback can't undo that. Nothing has been changed yet." : `${testsHold(c) ? "Its tests passed. " : ""}It is waiting because it changes stored data in a way a rollback can't undo.`, steps: [...(steps.length ? steps : ["Read why it needs you, and decide if that data can go."]), "Press Approve or Reject on the change request."] };
  }
  if (stage === "live")
    return {
      what: "It went live, and then a test of the live site failed. Visitors may see a problem.",
      steps: ["Open the live site and check that it works.", ...(c.kind === "change" ? ["If it is broken, open the change request and press Roll back. It takes a few seconds."] : []), ...(c.kind === "change" && c.rollback ? ["If this portal doesn't open, use the Earlier versions link: press the three dots beside the version before this one, then Instant Rollback."] : []), "Say “chase” in the project chat to have it fixed first."],
    };
  if (c.kind === "rollback") return { what: `${c.forward ? "Putting the newer version back" : "The rollback"} didn't finish. The live site may still show the version you wanted to leave.`, steps: ["Open the live site and check it.", `Read why it stopped, then press ${c.forward ? "Put back" : "Roll back"} again.`, "Say “chase” in the project chat if it stops again."] };
  return { what: `It stopped at ${stage ? STAGE[stage].label : "the pipeline"}. The live site was not changed.`, steps: ["You don't need to test anything. Claude has to fix this.", "Say “chase” in the project chat if you want it picked up now."] };
}

export function buildAlert(c: ChangeRow, kind: AlertKind, origin: string): AlertEmail {
  const app = APPS[c.app];
  const n = nameOf(c) || (c.state === "proposed" ? "A change" : "A merged change");
  const { what, steps } = kind === "beside" ? besideWords(c) : kind === "slow" ? SLOW : kind === "stuck" ? STUCK : alertWords(c);
  const heading = { held: `${n} needs your answer`, stopped: `${n} stopped`, live: `${n}: the live site may have a problem`, beside: `${n} is live, but a test failed`, slow: `${n} is approved, but not live yet`, stuck: `${n} is waiting, its checks hung` }[kind];
  const stage = broke(c);
  const failed = kind === "beside" ? [c.late, c.stages.live].filter((s) => s?.status === "failed") : [kind === "stuck" ? c.stages.checks : stage && c.stages[stage]];
  const failures = failed.flatMap((s) => s?.suites ?? []).flatMap((s) => s.problems.map((p) => p.title)).slice(0, 8);
  const page = `${origin}${changePath(c)}`;
  const tickets = c.tickets.map((t) => ({ label: ticketNumber(t), url: `${origin}/dashboard/tickets/${ticketNumber(t)}` }));
  const links = [
    ...(kind === "held" && c.candidate ? [{ label: "Open the new version", url: c.candidate }] : []),
    ...(c.liveUrl ? [{ label: "Open the live site", url: c.liveUrl }] : []),
    ...(kind === "beside" ? [c.late, c.stages.live].flatMap((s) => (s?.status === "failed" && s.run ? [{ label: "Full test run", url: s.run }] : [])) : []),
    ...(kind === "live" && c.rollback ? [{ label: "Earlier versions", url: c.rollback }] : []),
  ];
  const results = (["checks", "test", "candidate", "live"] as const).flatMap((s) => (c.stages[s]?.suites?.length ? [`${STAGE[s].label}: ${resultText(c.stages[s].suites)}`] : []));
  const lists: [string, string[]][] = [
    ["What to do", steps],
    ["Why it needs you", kind === "held" ? c.reasons.map((r) => r.text) : []],
    ["What failed", [...failed.flatMap((s) => (s?.note ? [s.note] : [])), ...failures]],
    ["Test results", results],
  ];
  const shown = lists.filter(([, l]) => l.length);
  const button = kind === "held" ? "Read it and answer" : (kind === "live" || kind === "beside") && c.kind === "change" ? "Open it to roll back" : "Open the change request";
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
