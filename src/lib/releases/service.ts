import "server-only";
import { after } from "next/server";
import { sendMail } from "@/lib/dashboard/mail";
import { dashboardConfig } from "@/lib/dashboard/config";
import { subjectStamp, zonedDate } from "@/lib/dashboard/window";
import { countSent, routesFor } from "@/lib/emails/store";
import { addComment, readPlans, saveEdit } from "@/lib/plans/store";
import { alertKind, buildAlert } from "./alert-email";
import { hostingFor, liveVersion, probe, promote, rebuild, switchTo } from "./hosting";
import { broughtBy, byLive, forwardTarget, APPS, asksFirst, besideFailed, bringsBack, changeNumber, DEFAULTS, existing, groupFor, isMoving, isStale, LATE_MS, logged, MERGED_MS, nameOf, nextRelease, openReasons, overtaken, replacedBy, resultText, rollbackTargets, serving, settingsOf, STAGE, STALE_MS, START_MS, testsBeside, testsHold, undoneBy, versionName, waits, withLate, withStage, type AppId, type Change, type ChangeRow, type Report, type Settings, type Stage } from "./model";
import { addChange, readChange, readReleases, readSettings, updateChange } from "./store";

/**
 * Carries out what the pipeline reports: moves the change request along, decides whether it may go
 * live, keeps its tickets in step and sends the alerts.
 */
const BY = "Release pipeline";
/** A ticket belongs to one app, so an app's pipeline can only touch its own. */
/** One change request holds all of an app's releases of a day, by the founder's calendar. */
const dayOf = (d: Date) => zonedDate(d, dashboardConfig.timeZone());
const own = (app: AppId, l: string[]) => [...new Set(l.filter((t) => t.startsWith(`${app}-`)))];

/** Emails the founder when it needs an answer or stopped. A failed send is logged; the page and its alert still say it. */
async function alert(c: ChangeRow, kind = alertKind(c)) {
  if (!kind) return;
  const { to } = (await routesFor("releases")).releases;
  if (!to.length) return;
  const mail = buildAlert(c, kind, dashboardConfig.origin());
  const sent = await sendMail({ to, ...mail, subject: `${mail.subject}, ${subjectStamp(new Date(), dashboardConfig.timeZone())}`, messageKey: `change-${c.id}-${kind}-${c.sha.slice(0, 7)}-${c.version}` });
  if (sent.ok) await countSent("releases");
  else console.error("[releases] alert not sent:", sent.reason);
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
  await tellTickets(c.tickets, `${nameOf(c)} ${c.stages.live?.status === "failed" ? "went live, but the live check failed" : "stopped before going live"}. The change request has the details.`);
  await alert(c);
}

/** The site was rolled back while this version was on its way, so it stays off. */
async function keepOff(c: ChangeRow, rollback: ChangeRow, now: Date) {
  const saved = await updateChange(c.id, (x) => (isMoving(x) ? stop(x, now, `The site was rolled back with ${nameOf(rollback)} while this version was on its way, so it was kept off.`) : null));
  if (saved) await stopped(saved);
}

/** The app's settings for a release that starts now. If they can't be read, they are as the last release found them. */
async function settingsNow(app: AppId, mine: ChangeRow[]): Promise<Settings> {
  let s: Settings;
  try {
    s = settingsOf(await readSettings(), app);
  } catch {
    console.error(`[releases] the ${app} settings couldn't be read, so the last known ones are used`);
    s = mine.find((c) => c.settings)?.settings ?? DEFAULTS;
  }
  return { ...s, holds: s.tests && s.holds };
}

/** It is what visitors see now: numbered, live at once, and what runs beside it is waiting to start. */
function nowLive(c: Change, release: number, now: Date, note?: string): Change {
  const next = logged({ ...withStage(c, "golive", { status: "passed", ...(note && { note }) }, now), state: "live", release: c.release ?? release, liveAt: now.toISOString() }, now, "Live.");
  const checked = c.settings?.live === false ? next : withStage(next, "live", { status: "waiting" }, now);
  return testsBeside(c) ? withLate(checked, { status: "waiting" }, now) : checked;
}

/** What follows once a change is live: the version before it is an earlier one, and its tickets hear of it. */
async function wentLive(saved: ChangeRow, others: ChangeRow[]) {
  for (const c of others.filter((x) => x.state === "live" && x.id !== saved.id)) await updateChange(c.id, (x) => (x.state === "live" ? { ...x, state: "past" } : null));
  if (saved.kind !== "change") return;
  const wait = saved.late?.status === "waiting" && !testsHold(saved);
  await tellTickets(saved.tickets, `Live with ${nameOf(saved)} (${versionName(saved)}). ${wait ? "Its automatic tests run beside it; a ticket it fixes closes when they pass." : saved.settings?.tests === false ? "Automatic tests are switched off for this app." : "Its tests passed before it went live."}`);
  if (!wait) await closeTickets(saved.fixes);
}

/** Something beside the live version failed. Nothing is undone; the founder and the tickets are told. */
async function besideBroke(c: ChangeRow, what: string) {
  if (!besideFailed(c)) return;
  await tellTickets(c.tickets, `${what} of ${nameOf(c)} failed. It is still live. The change request has the details.`);
  await alert(c, "beside");
}

/**
 * Does the live site already show another version the portal knows? Then a check that found the wrong version
 * found nothing wrong. The site switches a moment before the change is written down, so the record alone can't tell.
 */
async function overtakenLive(c: ChangeRow) {
  const shown = await liveVersion(c.app).catch(() => undefined);
  if (!shown || c.sha.startsWith(shown)) return false;
  const { changes } = await readReleases();
  return changes.some((x) => x.app === c.app && x.id > c.id && x.sha.startsWith(shown) && (isMoving(x) || x.state === "live"));
}
const dropLiveCheck = (id: number, now: Date) => updateChange(id, (x) => logged({ ...x, stages: Object.fromEntries(Object.entries(x.stages).filter(([s]) => s !== "live")) }, now, "Another version went live during the live check, so its result doesn’t count. The newer version has its own check."));

/** After the portal itself has switched the live version, it looks at the live site itself: hosting doesn't always tell the workflows about such a switch. */
async function checkLive(c: ChangeRow) {
  const suite = await probe(c.app, c.sha);
  const now = new Date();
  if (suite.failed && (await overtakenLive(c))) return void (await dropLiveCheck(c.id, now));
  const status = suite.failed ? ("failed" as const) : ("passed" as const);
  const saved = await updateChange(c.id, (x) => (x.stages.live && x.stages.live.status === c.stages.live?.status && !x.stages.live.ended ? logged(withStage(x, "live", { status, suites: [suite], note: "Checked by the portal." }, now), now, `Live check ${status}. ${resultText([suite])}`) : null));
  if (saved) await besideBroke(saved, "The live check");
}

/**
 * Nothing here may wait for ever on a signal from somewhere else: hosting and GitHub sometimes send none, or
 * hours late. Each wait has a time limit; after it the portal does the step itself if it can, or says so.
 * Called every 20 minutes by the clock (/api/cron/releases), by each app's own pipeline, and by the CI/CD page.
 */
async function watchApp(app: AppId, all: ChangeRow[], now: Date) {
  const mine = all.filter((c) => c.app === app);
  const age = (at: string) => now.getTime() - Date.parse(at);
  const busy = mine.some((c) => c.state === "running" && !isStale(c, now));

  // Merged, but no release started. While another one runs, it may only be waiting its turn.
  for (const c of mine.filter((x) => x.state === "proposed" && x.mergedAt && !x.unbuilt && age(x.mergedAt) > MERGED_MS && !busy)) {
    const saved = await updateChange(c.id, (x) => (x.state === "proposed" ? stop(x, now, "It was merged, but its release never started.") : null));
    if (saved) await stopped(saved);
  }

  // Approved, or a rollback, and not reported live: it may be live already, or the switch was missed.
  for (const c of mine.filter((x) => isMoving(x) && (x.state === "approved" || x.kind === "rollback") && age(x.updatedAt) > START_MS)) {
    const hosting = c.state === "approved" ? await hostingFor(app).catch(() => null) : null;
    const there = async () => !!(await liveVersion(app).then((v) => v && c.sha.startsWith(v)).catch(() => false));
    if ((await there()) || (hosting && (await promote(hosting, c.sha).catch(() => false)))) {
      const live = await updateChange(c.id, (x) => (isMoving(x) ? nowLive(x, x.release ?? nextRelease(all, app), new Date(), "Noticed by the portal.") : null));
      if (live) await wentLive(live, mine);
    } else if (c.state === "approved" && !c.told) {
      const saved = await updateChange(c.id, (x) => (x.state === "approved" && !x.told ? logged({ ...x, told: now.toISOString() }, now, "Approved, but not live yet. The founder was told.") : null));
      if (saved) await alert(saved, "slow");
    }
  }

  for (const c of mine.filter((x) => isStale(x, now) && (x.state === "running" || x.kind === "rollback"))) {
    const saved = await updateChange(c.id, (x) => (isStale(x, now) ? stop(x, now, "The pipeline stopped reporting.") : null));
    if (saved) await stopped(saved);
  }

  // Beside the live version: waiting too long to start, or started and never finished.
  const quiet = (s: Stage | undefined, limit = START_MS) => (s?.status === "waiting" && age(s.at) > limit ? "It didn't start." : s?.status === "running" && age(s.at) > STALE_MS ? "It stopped without a result." : "");
  for (const c of mine.filter((x) => x.state === "live")) {
    if (quiet(c.stages.live)) await checkLive(c);
    // After an approval the portal put it live, and the next look of the app's own pipeline starts its tests.
    const limit = c.decision?.answer === "approved" ? LATE_MS : START_MS;
    const why = quiet(c.late, limit);
    const saved = why && (await updateChange(c.id, (x) => (quiet(x.late, limit) ? logged(withLate(x, { ...x.late, status: "failed", note: why }, now), now, `Automatic tests: ${why}`) : null)));
    if (saved) await besideBroke(saved, "The automatic tests");
  }
}

/** Looks after every app. One that can't be looked after doesn't stop the others. */
export async function watchAll(now = new Date()): Promise<{ ok: boolean }> {
  const { state, changes } = await readReleases();
  if (state !== "ok") return { ok: false };
  let good = true;
  for (const app of Object.keys(APPS) as AppId[])
    await watchApp(app, changes, now).catch(() => {
      good = false;
      console.error(`[releases] ${app} couldn't be looked after`);
    });
  return { ok: good };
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
      // `built` is the version hosting built last, also when it was rolled back since: hosting compares with that one.
      // By when it went live, not by number: a pull request opened earlier can go live later.
      return ok({ sha: mine.find((c) => c.state === "live")?.sha ?? null, built: mine.filter((c) => c.kind === "change" && ["live", "past", "rolledback"].includes(c.state)).sort(byLive)[0]?.sha ?? null, holds: (await settingsNow(app, mine)).holds });

    // From a pull request: how its checks went, or whether it may be merged.
    case "checks":
    case "data": {
      const facts = { title: r.title, sha: r.sha, tickets: own(app, [...r.tickets, ...r.fixes]), fixes: own(app, r.fixes), reasons: r.reasons.filter(asksFirst), check: r.check, warning: r.warning, data: r.data };
      const known = mine.find((c) => c.prs.some((p) => p.n === r.pr));
      // Merged already: the pipeline has it now, so a late report from the pull request changes nothing.
      if (known && known.state !== "proposed" && known.state !== "closed") return ok({ id: known.id, approved: true });
      const next = (c: Change): Change => {
        // An answer counts for the very files it was given for. Edited since, it is asked again.
        const same = !!c.decision && facts.reasons.every((x) => c.decision!.keys?.includes(x.key));
        const open = openReasons({ ...(c as ChangeRow), ...facts, app }, changes).length > 0;
        const a: Change = { ...c, ...facts, state: "proposed", prs: [{ n: r.pr, title: r.title }], decision: same ? c.decision : undefined, asks: open && !(same && c.decision?.answer === "rejected") };
        if (r.action === "data") return { ...a, recheck: undefined };
        const line = r.status === "running" ? "Checks started." : `Checks ${r.status}. ${resultText(r.suites)}`.trim();
        return logged(withStage(r.status === "running" ? { ...a, told: undefined } : a, "checks", { status: r.status, suites: r.suites, note: r.note, run: r.run }, now), now, line);
      };
      const saved = known ? await updateChange(known.id, next) : await readChange(await addChange(app, next({ kind: "change", ...facts, state: "proposed", prs: [], stages: {}, log: [] })));
      if (saved?.asks && !known?.asks) {
        await tellTickets(saved.tickets, "It can lose stored data, so it waits for the founder’s answer before it is merged.");
        await alert(saved);
      }
      return ok({ id: saved?.id ?? known?.id, approved: !!saved && !openReasons(saved, [...changes, saved]).length });
    }

    case "stuck": {
      const hangs = (c: Change) => c.state === "proposed" && !c.mergedAt && !c.told && c.sha === r.sha && c.prs.some((p) => p.n === r.pr);
      const known = mine.find(hangs);
      const note = "GitHub hung while it was being checked, twice, so it wasn't merged.";
      const saved = known && (await updateChange(known.id, (c) => (hangs(c) ? logged(withStage({ ...c, told: now.toISOString() }, "checks", { status: "failed", suites: c.stages.checks?.suites ?? [], note, run: r.run }, now), now, `${note} The founder was told.`) : null)));
      if (saved) await alert(saved, "stuck");
      return ok({ told: !!saved });
    }

    case "dropped": {
      const known = mine.find((c) => c.state === "proposed" && c.prs.some((p) => p.n === r.pr));
      if (known) await updateChange(known.id, (c) => logged({ ...c, state: "closed" }, now, "The pull request was closed without being merged."));
      return ok();
    }

    // A second way to start a release: the merge asks here, and starts it itself when nothing else has.
    case "merged": {
      const numbers = r.prs.map((p) => p.n);
      const at = now.toISOString();
      const NOTHING = "It changes nothing on the site, so it has no release of its own and goes out with the next one.";
      // Its release had started before hosting said that there is nothing to build: it isn't a release after all.
      if (r.unbuilt) for (const c of mine.filter((x) => x.sha === r.sha && x.kind === "change" && x.state === "running")) await updateChange(c.id, (x) => (x.state === "running" ? logged({ ...x, state: "proposed", mergedAt: at, unbuilt: true, group: undefined, stages: x.stages.checks ? { checks: x.stages.checks } : {} }, now, `Hosting built nothing for it. ${NOTHING}`) : null));
      for (const c of mine.filter((x) => x.state === "proposed" && !x.mergedAt && x.prs.some((p) => numbers.includes(p.n)))) await updateChange(c.id, (x) => (x.state === "proposed" ? logged({ ...x, mergedAt: at, unbuilt: r.unbuilt }, now, r.unbuilt ? `Merged. ${NOTHING}` : "Merged. Its release should start in a few minutes.") : null));
      return ok({ started: !r.unbuilt && mine.some((c) => c.sha === r.sha && c.state !== "proposed" && c.state !== "approved"), approved: mine.some((c) => c.sha === r.sha && c.state === "approved"), holds: (await settingsNow(app, mine)).holds, unbuilt: r.unbuilt || mine.some((c) => c.unbuilt && c.prs.some((p) => numbers.includes(p.n))) });
    }

    case "open": {
      const numbers = r.prs.map((p) => p.n);
      const found = existing(changes, app, r.sha, numbers);
      // Built again without a new change (a changed setting, or a rollback): there is nothing to release.
      const known = mine.find((c) => c.sha === r.sha && (c.kind === "rollback" || ["live", "past", "rolledback"].includes(c.state)));
      if (known) return ok({ id: known.id, skip: true });
      // A pipeline from before the switches runs its tests first whatever they say, so its releases are recorded that way.
      const settings = r.settings ? await settingsNow(app, mine) : undefined;
      const facts = { title: r.title, sha: r.sha, prs: r.prs, tickets: own(app, [...r.tickets, ...r.fixes]), fixes: own(app, r.fixes), reasons: r.reasons.filter(asksFirst), check: r.check, warning: r.warning, data: r.data, candidate: r.candidate, liveUrl: r.liveUrl, rollback: r.rollback, settings, shortSet: r.shortSet, late: undefined, asks: undefined, recheck: undefined };
      const back = bringsBack(changes, app, numbers).map((c) => versionName(c) || nameOf(c)).join(", ");
      const start = (c: Change): Change => {
        // A second run of the same version keeps the answer it was given, and so does a merged pull request.
        const { checks } = c.stages;
        return logged(withStage({ ...c, ...facts, state: "running", decision: c.sha === r.sha || (c.state === "proposed" && c.decision?.answer === "approved") ? c.decision : undefined, stages: checks ? { checks } : {} }, settings?.holds === false ? "golive" : "test", { status: "running", run: r.run }, now), now, `Accepted. The pipeline started.${back ? ` It brings back ${back}, which was rolled back.` : ""}`);
      };
      const id = found?.id ?? (await addChange(app, start({ kind: "change", ...facts, state: "running", stages: {}, log: [] })));
      const group = found?.group ?? groupFor(changes, app, id, facts.reasons, now, dayOf);
      await updateChange(id, (c) => ({ ...(found ? start(c) : c), group }));
      for (const c of replacedBy(changes, app, id, numbers)) await updateChange(c.id, (x) => logged({ ...x, state: "superseded", replacedBy: id, group }, now, `Now part of ${changeNumber(group)}.`));
      return ok({ id, skip: false, settings });
    }

    case "stage": {
      const before = await readChange(r.id);
      if (!before || before.app !== app) return no(409, "That change request isn't in the pipeline.");
      const beside = { live: before.settings?.live !== false, tests: testsBeside(before) };
      const evidence = { suites: r.suites, note: r.note, run: r.run, site: r.site };
      const words = (s: string) => `${STAGE[r.stage].label} ${s}. ${[resultText(r.suites), r.note].filter(Boolean).join(". ")}`.trim();

      // The live check runs beside the version, so it changes nothing but its own result.
      if (r.stage === "live") {
        if (r.status === "failed" && (await overtakenLive(before))) {
          await dropLiveCheck(r.id, now);
          return ok({ overtaken: true, release: before.release ?? null });
        }
        const saved = await updateChange(r.id, (c) => (["live", "past", "rolledback"].includes(c.state) ? logged(withStage(c, "live", { status: r.status, ...evidence }, now), now, words(r.status === "running" ? "started" : r.status)) : null));
        if (!saved) return no(409, "That change request isn't live.");
        if (r.status === "failed") await besideBroke(saved, "The live check");
        return ok({ release: saved.release ?? null });
      }
      if (r.stage === "golive" && r.status === "passed") {
        if (before.state === "live") return ok({ release: before.release ?? null, beside });
        const saved = await updateChange(r.id, (c) => (isMoving(c) ? nowLive(c, nextRelease(changes, app), now, r.note) : null));
        if (!saved) return no(409, "That change request isn't in the pipeline.");
        await wentLive(saved, mine);
        return ok({ release: saved.release ?? null, beside });
      }
      const saved = await updateChange(r.id, (c) => (isMoving(c) ? { ...logged(withStage(c, r.stage, { status: r.status, ...evidence }, now), now, words(r.status === "running" ? "started" : r.status)), state: r.status === "failed" ? "failed" : c.state } : null));
      if (!saved) return no(409, "That change request isn't in the pipeline.");
      if (saved.state === "failed") await stopped(saved);
      return ok({ release: saved.release ?? null });
    }

    case "gate": {
      const c = await readChange(r.id);
      if (!c || c.app !== app || !isMoving(c)) return no(409, "That change request isn't in the pipeline.");
      if (testsHold(c) && (c.stages.test?.status !== "passed" || c.stages.candidate?.status !== "passed")) return no(409, "Its tests haven't passed.");
      // Going on would undo a rollback made a moment ago. Nobody is asked: it goes out with the next release, or when it is started again.
      const undone = overtaken(changes, c);
      if (undone) {
        await keepOff(c, undone, now);
        return ok({ go: false, stopped: true });
      }
      const reasons = openReasons(c, changes);
      const saved = await updateChange(c.id, (x) => logged(withStage({ ...x, reasons, state: reasons.length ? "held" : "running" }, "golive", { status: reasons.length ? "waiting" : "running" }, now), now, `${testsHold(c) ? "Its tests passed. " : ""}${reasons.length ? "Waiting for the founder’s answer." : "Going live."}`));
      if (saved?.state === "held") {
        await tellTickets(saved.tickets, `${nameOf(saved)} waits for the founder’s answer before it goes live.`);
        await alert(saved);
      }
      return ok({ go: !reasons.length });
    }

    // What should run beside the version that just went live? Asked by a run that then does it, so only one run gets a yes.
    case "beside": {
      const c = mine.find((x) => x.sha === r.sha && x.state === "live");
      const free = (s: Stage | undefined) => !!s && (s.status === "waiting" || s.status === "failed" || (s.status === "running" && now.getTime() - Date.parse(s.at) > STALE_MS));
      let [tests, live] = [false, false];
      const saved = c && (await updateChange(c.id, (x) => {
        [tests, live] = [free(x.late), free(x.stages.live)];
        if (!tests && !live) return null;
        const a = live ? withStage(x, "live", { status: "running", run: r.run }, now) : x;
        return tests ? withLate(a, { status: "running", run: r.run }, now) : a;
      }));
      return ok({ id: c?.id ?? null, tests: !!saved && tests, live: !!saved && live });
    }

    case "late": {
      const saved = await updateChange(r.id, (x) => (x.app === app && x.late ? logged(withLate(x, { status: r.status, suites: r.suites, note: r.note, run: r.run, site: r.site }, now), now, `Automatic tests beside the release ${r.status}. ${[resultText(r.suites), r.note].filter(Boolean).join(". ")}`.trim()) : null));
      if (!saved) return no(409, "No tests run beside that change request.");
      if (r.status === "failed") await besideBroke(saved, "The automatic tests");
      else if (saved.state === "live" || saved.state === "past") {
        await tellTickets(saved.fixes, `The automatic tests of ${nameOf(saved)} passed.`);
        await closeTickets(saved.fixes);
      }
      return ok();
    }

    // Vercel stops switching versions by itself after a rollback; this turns it back on.
    case "promote": {
      const c = await readChange(r.id);
      if (!c || c.app !== app || !isMoving(c) || (c.stages.golive?.status !== "running" && c.stages.golive?.status !== "passed")) return no(409, "That change request may not go live.");
      // The gate opens while the version is still being built. A rollback since then stands.
      const undone = overtaken(changes, c);
      if (undone) {
        await keepOff(c, undone, now);
        return ok({ done: false, stopped: true });
      }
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
      await watchApp(app, changes, now);
      // An approval may still need the pipeline to let it through.
      return ok({ approved: mine.filter((c) => c.state === "approved" && c.kind === "change").map((c) => ({ id: c.id, sha: c.sha })), busy: mine.some((c) => c.kind === "rollback" && c.state === "running" && !isStale(c, now)), beside: mine.filter((c) => c.state === "live" && c.late?.status === "waiting" && now.getTime() - Date.parse(c.late.at) > 2 * 60_000).map((c) => c.sha), recheck: mine.filter((c) => c.state === "proposed" && c.recheck).flatMap((c) => c.prs.map((p) => p.n)) });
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
      if (!waits(c)) return null;
      const words = `${choice === "approved" ? "Approved" : "Rejected"}${note ? `: ${note}` : "."}`;
      const next = logged({ ...c, state: choice, decision: { answer: choice, by, at: now.toISOString(), note, keys: c.reasons.map((r) => r.key) } }, now, words, by);
      // Not merged yet: a yes lets it be merged, and its release then asks nothing.
      if (c.state === "proposed") return { ...next, state: "proposed", asks: undefined, recheck: choice === "approved" };
      return choice === "approved" ? withStage(next, "golive", { status: "running" }, now) : withStage(next, "golive", { status: "failed", note: "Rejected by the founder." }, now);
    });
    if (!saved) return { ok: false, status: 409, error: "This change isn't waiting for an answer any more. Reload the page." };
    // With a hosting key it goes live now, or is built again, which sends it through the pipeline with this
    // answer. Without one, the pipeline lets it through on its next look.
    if (saved.state === "approved")
      after(async () => {
        const hosting = await hostingFor(saved.app).catch(() => null);
        if (!hosting) return;
        if (await promote(hosting, saved.sha).catch(() => false)) {
          const { changes } = await readReleases();
          const live = await updateChange(id, (c) => (c.state === "approved" ? nowLive(c, nextRelease(changes, c.app), new Date()) : null));
          if (!live) return;
          await wentLive(live, changes.filter((c) => c.app === live.app));
          if (live.stages.live) await checkLive(live);
          return;
        }
        const again = await rebuild(hosting, saved.sha).catch(() => null);
        console.error(`[releases] ${nameOf(saved)} not switched at once; ${again ? "it is being built again" : "the pipeline will do it on its next look"}`);
      });
    await tellTickets(saved.tickets, `${nameOf(saved) || "This change"} was ${choice} by the founder${note ? `: ${note}` : "."}`);
    return { ok: true };
  } catch {
    return { ok: false, status: 502, error: "The database didn't save that. Try again." };
  }
}

/**
 * Puts an earlier version back on the live address, or after a rollback the newer one again. It gets a line of its
 * own in the day's change request; the switch runs after the answer is sent, and the portal then checks the live site.
 */
export async function rollBack(app: AppId, toId: number, note: string, by: string, now = new Date()): Promise<{ ok: true; id: number } | { ok: false; status: number; error: string }> {
  const { state, changes } = await readReleases();
  if (state !== "ok") return { ok: false, status: 502, error: "The change requests can't be read, so nothing was changed. Try again." };
  const newer = forwardTarget(changes, app);
  const forward = newer?.id === toId;
  const to = forward ? newer : rollbackTargets(changes, app).find((c) => c.id === toId);
  const from = serving(changes, app);
  if (!to || !from) return { ok: false, status: 409, error: "That version can't be put back. Reload the page to see the ones that can." };
  if (changes.some((c) => c.app === app && c.kind === "rollback" && c.state === "running")) return { ok: false, status: 409, error: "The live version of this app is already being switched." };
  const hosting = await hostingFor(app).catch(() => null);
  if (!hosting) return { ok: false, status: 409, error: "There is no working hosting key for this app yet, so the portal can't switch its version." };

  const undone = forward ? broughtBy(changes, to) : undoneBy(changes, to);
  const tickets = [...new Set(undone.flatMap((c) => c.tickets))].slice(0, 40);
  let c: Change = { kind: "rollback", ...(forward && { forward }), title: `${forward ? "Forward" : "Back"} to ${versionName(to)} from ${versionName(from)}`, state: "running", sha: to.sha, prs: to.prs, tickets, fixes: [], reasons: [], check: "", data: "none", release: to.release, liveUrl: to.liveUrl ?? from.liveUrl, rollback: from.rollback, settings: { tests: false, holds: false, live: (await settingsNow(app, changes.filter((c) => c.app === app))).live }, stages: {}, log: [], decision: { answer: "approved", by, at: now.toISOString(), note } };
  c = logged(withStage(c, "golive", { status: "running" }, now), now, `${forward ? `Putting ${versionName(to)} back was` : "Rollback"} asked for${note ? `: ${note}` : "."}`, by);
  let id: number;
  let inGroup = "";
  try {
    id = await addChange(app, c);
    const group = groupFor(changes, app, id, [], now, dayOf);
    await updateChange(id, (x) => ({ ...x, group }));
    inGroup = changeNumber(group);
  } catch {
    return { ok: false, status: 502, error: "The database didn't save that, so nothing was changed. Try again." };
  }

  after(async () => {
    // Vercel goes back with a rollback, and forward again with a promotion, which also ends the rollback there.
    const change = forward ? promote(hosting, to.sha).then((ok) => (ok ? { ok, instant: true } : { ok, why: `Vercel didn't put ${versionName(to)} back. It comes back with this app's next release.` })) : switchTo(hosting, to.sha);
    const done = await change.catch((e: unknown) => ({ ok: false as const, why: e instanceof Error ? e.message : "The hosting service didn't answer." }));
    const at = new Date();
    if (!done.ok) {
      const saved = await updateChange(id, (x) => stop(x, at, `The live site was not changed. ${done.why}`));
      if (saved) await alert(saved);
      return;
    }
    const live = await updateChange(id, (x) => nowLive(x, to.release!, at, done.instant ? "Switched to the version already built and tested." : "Built again from the same code, because only the latest earlier version is kept ready."));
    for (const u of undone) {
      if (forward) {
        await updateChange(u.id, (x) => logged({ ...x, state: "past", replacedBy: undefined }, at, `Live again with ${inGroup}.`, by));
        await closeTickets(u.fixes);
        continue;
      }
      await updateChange(u.id, (x) => logged({ ...x, state: "rolledback", replacedBy: id }, at, `Rolled back to ${versionName(to)} with ${inGroup}.`, by));
      await reopenTickets(u.fixes, `Its fix was rolled back with ${inGroup}. Find what went wrong, fix it, and release it again.`);
    }
    if (live) {
      await wentLive(live, changes.filter((c) => c.app === app && !undone.includes(c)));
      if (live.stages.live) await checkLive(live);
    }
  });
  return { ok: true, id };
}
