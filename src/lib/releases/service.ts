import "server-only";
import { after } from "next/server";
import { sendMail } from "@/lib/dashboard/mail";
import { dashboardConfig } from "@/lib/dashboard/config";
import { subjectStamp } from "@/lib/dashboard/window";
import { addComment, readPlans, saveEdit } from "@/lib/plans/store";
import { alertKind, buildAlert } from "./alert-email";
import { hostingFor, promote, rebuild, switchTo } from "./hosting";
import { againReasons, changeNumber, existing, isMoving, isStale, lateFailed, logged, nextRelease, openReasons, overtaken, replacedBy, resultText, rollbackTargets, runsLate, serving, STAGE, STALE_MS, undoneBy, versionName, withLate, withStage, type AppId, type Change, type ChangeRow, type Report } from "./model";
import { addChange, readChange, readReleases, readSettings, updateChange } from "./store";

/**
 * Carries out what the pipeline reports: moves the change request along, decides whether it may go
 * live, keeps its tickets in step and sends the alerts.
 */
const BY = "Release pipeline";
/** A ticket belongs to one app, so an app's pipeline can only touch its own. */
const own = (app: AppId, l: string[]) => [...new Set(l.filter((t) => t.startsWith(`${app}-`)))];

/** Emails the founder when it needs an answer or stopped. A failed send is logged; the page and its alert still say it. */
async function alert(c: ChangeRow, kind = alertKind(c)) {
  const to = dashboardConfig.ticketRecipients().length ? dashboardConfig.ticketRecipients() : dashboardConfig.allowedEmails();
  if (!kind || !to.length) return;
  const mail = buildAlert(c, kind, dashboardConfig.origin());
  const sent = await sendMail({ to, ...mail, subject: `${mail.subject}, ${subjectStamp(new Date(), dashboardConfig.timeZone())}`, messageKey: `change-${c.id}-${kind}-${c.sha.slice(0, 7)}-${c.version}` });
  if (!sent.ok) console.error("[releases] alert not sent:", sent.reason);
}

/** A comment on each ticket. A ticket problem never stops a release: it is logged and the change request keeps the facts. */
async function tellTickets(ids: string[], text: string) {
  for (const id of ids) {
    const r = await addComment({ id, text }, BY);
    if (!r.ok) console.error(`[releases] comment on ${id} not saved (${r.status})`);
  }
}

async function closeTickets(ids: string[]) {
  for (const id of ids) {
    const { plans } = await readPlans();
    const t = plans.issues.find((x) => x.id === id);
    if (!t || t.status === "done") continue;
    const r = await saveEdit({ collection: "issues", id, version: t.version, patch: { status: "done", next: "None. This is fixed.", waits: "Nobody.", who: "claude", ask: "" } }, BY);
    if (!r.ok) console.error(`[releases] ${id} not closed (${r.status})`);
  }
}

/** Its fix is no longer on the live site, so the ticket is open again. */
async function reopenTickets(ids: string[], text: string) {
  for (const id of ids) {
    const { plans } = await readPlans();
    const t = plans.issues.find((x) => x.id === id);
    if (!t || t.status !== "done") continue;
    const r = await saveEdit({ collection: "issues", id, version: t.version, patch: { status: "todo", next: text, waits: "Claude.", who: "claude" } }, BY);
    if (!r.ok) console.error(`[releases] ${id} not reopened (${r.status})`);
  }
}

async function stopped(c: ChangeRow) {
  await tellTickets(c.tickets, `${changeNumber(c.id)} ${c.stages.live?.status === "failed" ? "went live, but the live check failed" : "stopped before going live"}. The change request has the details.`);
  await alert(c);
}

/** May browser tests stop this app's releases? Off until the founder switches it on. If the switch can't be read, it is as the last release found it. */
async function browserTestsStop(app: AppId, mine: ChangeRow[]): Promise<boolean> {
  try {
    return (await readSettings()).find((s) => s.app === app)?.browser_tests ?? false;
  } catch {
    console.error(`[releases] the ${app} setting couldn't be read, so the last known one is used`);
    return mine.find((c) => c.browserTests !== undefined)?.browserTests ?? false;
  }
}

async function lateStopped(c: ChangeRow) {
  if (!lateFailed(c)) return;
  await tellTickets(c.tickets, `The browser tests of ${changeNumber(c.id)} failed. They ran beside the release and didn't stop it. The change request has the details.`);
  await alert(c, "late");
}

type Reply = { status: number; body: object };
const ok = (body: object = {}): Reply => ({ status: 200, body: { ok: true, ...body } });
const no = (status: number, error: string): Reply => ({ status, body: { ok: false, error } });

export async function handleReport(app: AppId, r: Report, now = new Date()): Promise<Reply> {
  const { state, changes } = await readReleases();
  if (state !== "ok") return no(503, "The change requests can't be read.");
  const mine = changes.filter((c) => c.app === app);

  switch (r.action) {
    case "base":
      return ok({ sha: mine.find((c) => c.state === "live")?.sha ?? null });

    case "checks": {
      const facts = { title: r.title, sha: r.sha, tickets: own(app, [...r.tickets, ...r.fixes]), fixes: own(app, r.fixes), reasons: r.reasons, check: r.check, data: r.data };
      const stage = { status: r.status, suites: r.suites, note: r.note, run: r.run };
      const line = r.status === "running" ? "Checks started." : `Checks ${r.status}. ${resultText(r.suites)}`.trim();
      const known = mine.find((c) => c.prs.some((p) => p.n === r.pr));
      // Merged already: the pipeline has it now, so a late report from the pull request changes nothing.
      if (known && known.state !== "proposed" && known.state !== "closed") return ok({ id: known.id });
      const next = (c: Change) => logged(withStage({ ...c, ...facts, state: "proposed", prs: [{ n: r.pr, title: r.title }] }, "checks", stage, now), now, line);
      if (known) {
        await updateChange(known.id, next);
        return ok({ id: known.id });
      }
      return ok({ id: await addChange(app, next({ kind: "change", ...facts, state: "proposed", prs: [], stages: {}, log: [] })) });
    }

    case "dropped": {
      const known = mine.find((c) => c.state === "proposed" && c.prs.some((p) => p.n === r.pr));
      if (known) await updateChange(known.id, (c) => logged({ ...c, state: "closed" }, now, "The pull request was closed without being merged."));
      return ok();
    }

    case "open": {
      const numbers = r.prs.map((p) => p.n);
      const found = existing(changes, app, r.sha, numbers);
      // Built again without a new change (a changed setting, or a rollback): there is nothing to release.
      const known = mine.find((c) => c.sha === r.sha && (c.kind === "rollback" || ["live", "past", "rolledback"].includes(c.state)));
      if (known) return ok({ id: known.id, skip: true, browserTests: false });
      const browserTests = await browserTestsStop(app, mine);
      const facts = { title: r.title, sha: r.sha, prs: r.prs, tickets: own(app, [...r.tickets, ...r.fixes]), fixes: own(app, r.fixes), reasons: [...r.reasons, ...againReasons(changes, app, numbers)], check: r.check, data: r.data, candidate: r.candidate, liveUrl: r.liveUrl, rollback: r.rollback, browserTests, shortSet: r.shortSet, late: undefined };
      const start = (c: Change): Change => {
        // A second run of the same version keeps the answer it was given.
        const { checks } = c.stages;
        return logged(withStage({ ...c, ...facts, state: "running", decision: c.sha === r.sha ? c.decision : undefined, stages: checks ? { checks } : {} }, "test", { status: "running", run: r.run }, now), now, "Accepted. The pipeline started.");
      };
      const id = found?.id ?? (await addChange(app, start({ kind: "change", ...facts, state: "running", stages: {}, log: [] })));
      if (found) await updateChange(found.id, start);
      for (const c of replacedBy(changes, app, id, numbers)) await updateChange(c.id, (x) => logged({ ...x, state: "superseded", replacedBy: id }, now, `Now part of ${changeNumber(id)}.`));
      return ok({ id, skip: false, browserTests });
    }

    case "stage": {
      const live = r.stage === "live" && r.status === "passed";
      const saved = await updateChange(r.id, (c) => {
        if (c.app !== app || !isMoving(c)) return null;
        const words = r.status === "running" ? "started" : r.stage === "golive" && r.status === "passed" ? "done" : r.status;
        const next = logged(withStage(c, r.stage, { status: r.status, suites: r.suites, note: r.note, run: r.run, site: r.site }, now), now, `${STAGE[r.stage].label} ${words}. ${[resultText(r.suites), r.note].filter(Boolean).join(". ")}`.trim());
        const reached = r.stage === "golive" && r.status === "passed" && !c.release;
        return { ...next, state: r.status === "failed" ? "failed" : live ? "live" : c.state, ...(reached && { release: nextRelease(changes, app) }), ...(live && { liveAt: now.toISOString() }) };
      });
      if (!saved) return no(409, "That change request isn't in the pipeline.");
      if (saved.state === "failed") await stopped(saved);
      if (live) {
        for (const c of mine.filter((x) => x.state === "live" && x.id !== saved.id)) await updateChange(c.id, (x) => ({ ...x, state: "past" }));
        if (saved.kind === "change") {
          await tellTickets(saved.tickets, `Live with ${changeNumber(saved.id)} (${versionName(saved)}), tested before and after going live.`);
          await closeTickets(saved.fixes);
        }
      }
      return ok({ release: saved.release ?? null });
    }

    case "gate": {
      const c = await readChange(r.id);
      if (!c || c.app !== app || !isMoving(c)) return no(409, "That change request isn't in the pipeline.");
      if (c.stages.test?.status !== "passed" || c.stages.candidate?.status !== "passed") return no(409, "Its tests haven't passed.");
      const reasons = openReasons({ ...c, reasons: [...c.reasons.filter((x) => !x.key.startsWith("after-")), ...overtaken(changes, c)] }, changes);
      const saved = await updateChange(c.id, (x) => logged(withStage({ ...x, reasons, state: reasons.length ? "held" : "running" }, "golive", { status: reasons.length ? "waiting" : "running" }, now), now, reasons.length ? "Every test passed. Waiting for the founder’s answer." : "Every test passed. Going live."));
      if (saved?.state === "held") {
        await tellTickets(saved.tickets, `${changeNumber(saved.id)} passed its tests and waits for the founder’s answer before it goes live.`);
        await alert(saved);
      }
      return ok({ go: !reasons.length });
    }

    case "late": {
      // Not for a rollback, which puts back a version that was tested before, nor where the release itself waited for all of these tests.
      const c = mine.find((x) => x.sha === r.sha && runsLate(x) && x.state !== "superseded");
      if (!c || (r.status === "running" && c.late?.status === "passed")) return ok({ run: false });
      const saved = await updateChange(c.id, (x) => logged(withLate(x, { status: r.status, suites: r.suites, note: r.note, run: r.run, site: r.site }, now), now, `Browser tests ${r.status === "running" ? "started beside the release" : r.status}. ${[resultText(r.suites), r.note].filter(Boolean).join(". ")}`.trim()));
      if (saved) await lateStopped(saved);
      return ok({ id: c.id, run: true });
    }

    // Vercel stops switching versions by itself after a rollback; this turns it back on.
    case "promote": {
      const c = await readChange(r.id);
      if (!c || c.app !== app || !isMoving(c) || (c.stages.golive?.status !== "running" && c.stages.golive?.status !== "passed")) return no(409, "That change request may not go live.");
      const hosting = await hostingFor(app);
      return ok({ done: !!hosting && (await promote(hosting, c.sha)) });
    }

    case "abort": {
      const saved = await updateChange(r.id, (c) => {
        if (c.app !== app || !isMoving(c)) return null;
        return stop(c, now, r.note || "The pipeline itself stopped before it finished.", r.run);
      });
      if (saved) await stopped(saved);
      return ok();
    }

    case "next": {
      for (const c of mine.filter((x) => isStale(x, now) && x.state === "running")) {
        const saved = await updateChange(c.id, (x) => (isStale(x, now) ? stop(x, now, "The pipeline stopped reporting.") : null));
        if (saved) await stopped(saved);
      }
      const quiet = (c: Change) => c.late?.status === "running" && now.getTime() - Date.parse(c.late.at) > STALE_MS;
      for (const c of mine.filter(quiet)) {
        const saved = await updateChange(c.id, (x) => (quiet(x) ? logged(withLate(x, { ...x.late, status: "failed", note: "The browser tests stopped without a result." }, now), now, "The browser tests stopped without a result.") : null));
        if (saved) await lateStopped(saved);
      }
      // A rollback is checked once the site has switched; an approval may still need the pipeline to let it through.
      return ok({ approved: mine.filter((c) => c.state === "approved" && (c.kind === "change" || c.stages.golive?.status === "passed")).map((c) => ({ id: c.id, sha: c.sha })), busy: mine.some((c) => c.kind === "rollback" && c.state === "running" && !isStale(c, now)) });
    }
  }
}

function stop(c: ChangeRow, now: Date, note: string, run?: string): Change {
  const at = (["live", "golive", "candidate", "test"] as const).find((s) => c.stages[s]?.status === "running") ?? "golive";
  return logged({ ...withStage(c, at, { ...c.stages[at], status: "failed", note, ...(run && { run }) }, now), state: "failed" }, now, note);
}

export type Answer = { ok: true } | { ok: false; status: number; error: string };

/** The founder's yes or no. A yes is picked up by the app's own pipeline, which then puts the change live. */
export async function answer(id: number, choice: "approved" | "rejected", note: string, by: string, now = new Date()): Promise<Answer> {
  try {
    const saved = await updateChange(id, (c) => {
      if (c.state !== "held") return null;
      const words = `${choice === "approved" ? "Approved" : "Rejected"}${note ? `: ${note}` : "."}`;
      const next = logged({ ...c, state: choice, decision: { answer: choice, by, at: now.toISOString(), note } }, now, words, by);
      return choice === "approved" ? withStage(next, "golive", { status: "running" }, now) : withStage(next, "golive", { status: "failed", note: "Rejected by the founder." }, now);
    });
    if (!saved) return { ok: false, status: 409, error: "This change isn't waiting for an answer any more. Reload the page." };
    // With a hosting key it goes live now, or is built again, which sends it through the pipeline with this
    // answer. Without one, the pipeline lets it through on its next look.
    if (choice === "approved")
      after(async () => {
        const hosting = await hostingFor(saved.app).catch(() => null);
        if (!hosting || (await promote(hosting, saved.sha).catch(() => false))) return;
        const again = await rebuild(hosting, saved.sha).catch(() => null);
        console.error(`[releases] ${changeNumber(id)} not switched at once; ${again ? "it is being built again" : "the pipeline will do it on its next look"}`);
      });
    await tellTickets(saved.tickets, `${changeNumber(id)} was ${choice} by the founder${note ? `: ${note}` : "."}`);
    return { ok: true };
  } catch {
    return { ok: false, status: 502, error: "The database didn't save that. Try again." };
  }
}

/**
 * Puts an earlier version back on the live address. It gets a change request of its own; the switch runs
 * after the answer is sent, and the app's pipeline then runs the full live check.
 */
export async function rollBack(app: AppId, toId: number, note: string, by: string, now = new Date()): Promise<{ ok: true; id: number } | { ok: false; status: number; error: string }> {
  const { state, changes } = await readReleases();
  if (state !== "ok") return { ok: false, status: 502, error: "The change requests can't be read, so nothing was changed. Try again." };
  const to = rollbackTargets(changes, app).find((c) => c.id === toId);
  const from = serving(changes, app);
  if (!to || !from) return { ok: false, status: 409, error: "That version can't be put back. Reload the page to see the ones that can." };
  if (changes.some((c) => c.app === app && c.kind === "rollback" && c.state === "running")) return { ok: false, status: 409, error: "A rollback is already running for this app." };
  const hosting = await hostingFor(app).catch(() => null);
  if (!hosting) return { ok: false, status: 409, error: "There is no working hosting key for this app yet, so the portal can't switch its version." };

  const undone = undoneBy(changes, to);
  const tickets = [...new Set(undone.flatMap((c) => c.tickets))].slice(0, 40);
  let c: Change = { kind: "rollback", title: `Back to ${versionName(to)} from ${versionName(from)}`, state: "running", sha: to.sha, prs: to.prs, tickets, fixes: [], reasons: [], check: "", data: "none", release: to.release, liveUrl: to.liveUrl ?? from.liveUrl, rollback: from.rollback, stages: {}, log: [], decision: { answer: "approved", by, at: now.toISOString(), note } };
  c = logged(withStage(c, "golive", { status: "running" }, now), now, `Rollback asked for${note ? `: ${note}` : "."}`, by);
  let id: number;
  try {
    id = await addChange(app, c);
  } catch {
    return { ok: false, status: 502, error: "The database didn't save that, so nothing was changed. Try again." };
  }

  after(async () => {
    const done = await switchTo(hosting, to.sha).catch((e: unknown) => ({ ok: false as const, why: e instanceof Error ? e.message : "The hosting service didn't answer." }));
    const at = new Date();
    if (!done.ok) {
      const saved = await updateChange(id, (x) => stop(x, at, `The live site was not changed. ${done.why}`));
      if (saved) await alert(saved);
      return;
    }
    await updateChange(id, (x) => ({ ...logged(withStage(withStage(x, "golive", { status: "passed", note: done.instant ? "Switched to the version already built and tested." : "Built again from the same code, because only the latest earlier version is kept ready." }, at), "live", { status: "running" }, at), at, `${versionName(to)} is on the live address again.`), state: "approved" }));
    for (const u of undone) {
      await updateChange(u.id, (x) => logged({ ...x, state: "rolledback", replacedBy: id }, at, `Rolled back with ${changeNumber(id)}.`, by));
      await reopenTickets(u.fixes, `Its fix was rolled back with ${changeNumber(id)}. Find what went wrong, fix it, and release it again.`);
    }
  });
  return { ok: true, id };
}
