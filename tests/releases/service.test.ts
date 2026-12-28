import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { alertWords, buildAlert } from "../../src/lib/releases/alert-email";
import { bringsBack, besideFailed, groupFor, groups, nameOf, needAnswer, problems, report, rollbackTargets, serving, undoneBy, waits, type Change, type ChangeRow, type Report } from "../../src/lib/releases/model";
import { answer, handleReport } from "../../src/lib/releases/service";
import { readReleases } from "../../src/lib/releases/store";

/** The database, as its functions behave, in memory. */
type Rel = { id: number; app: string; data: Change; version: number; created_at: string; updated_at: string };
type Ticket = { collection: string; id: string; data: Record<string, unknown>; version: number; updated_at: string; updated_by: string };
let releases: Rel[] = [];
let tickets: Ticket[] = [];
type Saved = { app: string; tests: boolean; holds: boolean; live: boolean };
let settings: Saved[] | null = [];
/** The app's switches: tests run, tests may stop a release, the live site is checked. */
const set = (tests: boolean, holds: boolean, live = true) => (settings = [{ app: "home", tests, holds, live }]);

const at = "2026-12-26T00:00:00Z";
const rpc: Record<string, (b: Record<string, never>) => unknown> = {
  release_list: () => [...releases].sort((a, b) => b.id - a.id),
  release_get: (b) => releases.filter((r) => r.id === b.p_id),
  release_save: (b) => {
    if (b.p_id === null) return releases.push({ id: releases.length + 1, app: b.p_app, data: b.p_data, version: 1, created_at: at, updated_at: new Date().toISOString() });
    const r = releases.find((x) => x.id === b.p_id && x.version === b.p_version);
    if (!r) return null;
    Object.assign(r, { data: b.p_data, version: r.version + 1, updated_at: new Date().toISOString() });
    return r.id;
  },
  release_settings: () => {
    if (!settings) throw new Error("no answer");
    return settings;
  },
  release_keys: () => [],
  plan_records_all: () => tickets,
  plan_record_save: (b) => {
    const t = tickets.find((x) => x.id === b.p_id && x.version === b.p_version);
    if (!t) return null;
    Object.assign(t, { data: { ...t.data, ...(b.p_patch as object) }, version: t.version + 1 });
    return t.version;
  },
};
/** The version the live site shows. */
let shows = "a";
globalThis.fetch = (async (url: string, init: RequestInit) => {
  const name = String(url).split("/rpc/")[1];
  if (!name) return Response.json({ version: shows.repeat(12) });
  return Response.json(rpc[name](JSON.parse(String(init.body))));
}) as typeof fetch;

beforeEach(() => {
  process.env.PROGRESS_WRITE_KEY = "k";
  process.env.TICKET_EMAIL_TO = "";
  process.env.DASHBOARD_ALLOWED_EMAILS = "";
  releases = [];
  shows = "a";
  set(true, true);
  tickets = ["home-1", "home-2", "works-1"].map((id) => ({ collection: "issues", id, data: { title: "T", app: id.split("-")[0], who: "claude", status: "doing", next: "Fix it" }, version: 1, updated_at: at, updated_by: "x" }));
});

const sha = (c: string) => c.repeat(40);
const send = async (r: object) => {
  const { status, body } = await handleReport("home", report.parse(r) as Report);
  return { status, ...(body as { id: number; go: boolean; skip: boolean; beside: { live: boolean; tests: boolean }; live: boolean; tests: boolean; started: boolean; holds: boolean; stopped: boolean; approved: unknown[]; recheck: number[]; sha: string; release: number }) };
};
const passed = { status: "passed", suites: [{ name: "Tests", passed: 9, failed: 0 }] };
const open = (over: object = {}) => send({ action: "open", title: "A change", sha: sha("a"), prs: [{ n: 1, title: "A change" }], tickets: ["home-1", "home-2"], fixes: ["home-1"], settings: true, ...over });
async function tested(id: number) {
  for (const stage of ["test", "candidate"]) await send({ action: "stage", id, stage, ...passed });
  return send({ action: "gate", id });
}
async function live(id: number) {
  await send({ action: "stage", id, stage: "golive", ...passed });
  return send({ action: "stage", id, stage: "live", ...passed });
}
const all = async () => (await readReleases()).changes;
const row = async (id: number) => (await all()).find((c) => c.id === id) as ChangeRow;
const ticket = (id: string) => tickets.find((t) => t.id === id)!.data as { status: string; next: string; activity?: { kind: string; text: string }[] };

test("a tested change goes live by itself, gets a version number, closes what it fixes and only comments on the rest", async () => {
  const pr = await send({ action: "checks", pr: 1, title: "A change", sha: sha("9"), tickets: ["home-1"], fixes: ["home-1"], ...passed });
  const { id, skip } = await open();
  assert.equal(id, pr.id, "the pull request's change request carries on");
  assert.equal(skip, false);
  assert.equal((await tested(id)).go, true);
  assert.equal((await live(id)).release, 1);
  const c = await row(id);
  assert.deepEqual([c.state, c.release, Object.values(c.stages).every((s) => s.status === "passed")], ["live", 1, true]);
  assert.deepEqual([ticket("home-1").status, ticket("home-1").next], ["done", "None. This is fixed."]);
  assert.ok(ticket("home-1").activity!.some((a) => a.kind === "change" && a.text.includes("In progress → Done")));
  assert.equal(ticket("home-2").status, "doing");
  assert.ok(ticket("home-2").activity!.some((a) => a.text.includes("CHG-1 (v1)")));
  assert.equal((await send({ action: "base" })).sha, sha("a"));
  assert.equal((await open()).skip, true, "the same version built again releases nothing");
});

test("checks that hung twice are said once, and a new try starts afresh", async () => {
  const checks = (over: object) => send({ action: "checks", pr: 1, title: "A change", sha: sha("9"), tickets: [], fixes: [], ...over });
  const { id } = await checks(passed);
  const stuck = async (s = sha("9")) => (await send({ action: "stuck", pr: 1, sha: s }) as unknown as { told: boolean }).told;
  assert.equal(await stuck(sha("8")), false, "an older commit");
  assert.deepEqual([await stuck(), await stuck()], [true, false]);
  const c = await row(id);
  assert.deepEqual([c.state, c.stages.checks?.status], ["proposed", "failed"]);
  const mail = buildAlert(c, "stuck", "https://wonderapps.biz");
  assert.match(mail.subject, /its checks hung/);
  assert.match(mail.text, /live site was not changed/);
  await checks({ status: "running", suites: [] });
  assert.equal((await row(id)).told, undefined);
});

test("a release keeps what must be done before going back past it", async () => {
  const { id } = await open({ warning: "Open sign-in first." });
  assert.equal((await row(id)).warning, "Open sign-in first.");
  assert.equal((await row((await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] })).id)).warning, undefined);
});

test("the version built last is the one that went live last, whatever its number", async () => {
  const early = await send({ action: "checks", pr: 1, title: "Opened first", sha: sha("9"), tickets: [], fixes: [], ...passed });
  const second = await open({ sha: sha("b"), prs: [{ n: 2, title: "Opened second" }] });
  await tested(second.id);
  await live(second.id);
  const first = await open();
  assert.equal(first.id, early.id);
  await tested(first.id);
  await live(first.id);
  Object.assign(releases[1].data, { liveAt: "2026-01-01T00:00:00Z" });
  assert.equal((await send({ action: "base" }) as unknown as { built: string }).built, sha("a"));
});

test("a release that turns out to build nothing goes back to waiting for the next one", async () => {
  const { id } = await open();
  assert.equal((await send({ action: "merged", sha: sha("a"), prs: [], unbuilt: true })).started, false);
  const c = await row(id);
  assert.deepEqual([c.state, c.unbuilt, c.group, c.stages.golive, c.stages.test], ["proposed", true, undefined, undefined, undefined]);
  const next = await open({ sha: sha("b"), prs: [{ n: 1, title: "A change" }, { n: 2, title: "B" }] });
  await tested(next.id);
  assert.equal((await live(next.id)).release, 1);
  assert.equal(ticket("home-1").status, "done");
});

test("nothing goes live without passing both test stages", async () => {
  const { id } = await open();
  assert.equal((await send({ action: "gate", id })).status, 409);
  await send({ action: "stage", id, stage: "test", ...passed });
  assert.equal((await send({ action: "gate", id })).status, 409);
});

test("a failure stops it, leaves the tickets open and says the live site wasn't changed", async () => {
  const { id } = await open();
  await send({ action: "stage", id, stage: "test", status: "failed", suites: [{ name: "Browser tests", passed: 3, failed: 1, problems: [{ title: "contact form <b>", error: "x" }] }] });
  const c = await row(id);
  assert.equal(c.state, "failed");
  assert.equal(ticket("home-1").status, "doing");
  assert.equal((await send({ action: "gate", id })).status, 409);
  assert.deepEqual(problems(await all()).map((x) => x.id), [id]);
  const mail = buildAlert(c, "stopped", "https://wonderapps.biz");
  assert.match(mail.subject, /^WonderHome: CHG-1 stopped \(HOME-1, HOME-2\)$/);
  assert.match(mail.text, /live site was not changed/);
  assert.ok(mail.html.includes("contact form &lt;b&gt;") && !/<img/i.test(mail.html));
});

test("doubt holds it for an answer; what was approved once isn't asked again", async () => {
  const reasons = [{ key: "data/0009_x.sql", text: "It removes stored data." }];
  const first = await open({ reasons, check: "1. Open the page\n2. Read the price" });
  assert.equal((await tested(first.id)).go, false);
  const c = await row(first.id);
  assert.equal(c.state, "held");
  assert.deepEqual(alertWords(c).steps, ["Open the page", "Read the price", "Press Approve or Reject on the change request."]);
  assert.deepEqual((await send({ action: "next" })).approved, []);

  Object.assign(releases[0].data, { state: "approved", decision: { answer: "approved", by: "x", at, note: "" } });
  assert.deepEqual((await send({ action: "next" })).approved, [{ id: 1, sha: sha("a") }]);
  const second = await open({ sha: sha("b"), prs: [{ n: 1, title: "A" }, { n: 2, title: "B" }], reasons });
  assert.deepEqual([(await row(1)).state, (await row(1)).replacedBy], ["superseded", second.id]);
  assert.equal((await tested(second.id)).go, true);
});

test("an app can't touch another app's tickets or change requests", async () => {
  const { id } = await open({ tickets: ["works-1", "home-1"], fixes: ["works-1"] });
  assert.deepEqual([(await row(id)).tickets, (await row(id)).fixes], [["home-1"], []]);
  const r = await handleReport("works", report.parse({ action: "stage", id, stage: "test", ...passed }) as Report);
  assert.equal(r.status, 409);
});

test("rollback: the versions to choose from, what each undoes, and the change coming back by itself", async () => {
  for (const [i, c] of ["a", "b", "c"].entries()) {
    const { id } = await open({ sha: sha(c), prs: [{ n: i + 1, title: c }], data: i === 2 ? "breaking" : "none" });
    await tested(id);
    await live(id);
  }
  const l = await all();
  assert.equal(serving(l, "home")?.release, 3);
  assert.deepEqual(rollbackTargets(l, "home").map((c) => c.release), [2, 1]);
  assert.deepEqual(undoneBy(l, l.find((c) => c.release === 1)!).map((c) => c.release), [3, 2]);
  assert.deepEqual(l.map((c) => c.state), ["live", "past", "past"]);

  releases[2].data.state = "rolledback";
  assert.deepEqual(bringsBack(await all(), "home", [3]).map((c) => c.id), [3]);
  const again = await open({ sha: sha("d"), prs: [{ n: 3, title: "c" }, { n: 4, title: "d" }] });
  assert.equal((await tested(again.id)).go, true);
  assert.ok((await row(again.id)).log.some((x) => x.text.includes("brings back v3")));
});

test("a release on its way when the site is rolled back is kept off, and nobody is asked", async () => {
  const one = await open();
  await tested(one.id);
  await live(one.id);
  const two = await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] });
  const back = { ...releases[0], id: 3, created_at: "2020-01-01T00:00:00Z", data: { ...releases[0].data, kind: "rollback" as const, state: "live" as const } };
  releases.push(back);
  assert.equal((await tested(two.id)).go, true, "one from before it started doesn't count");
  Object.assign(releases[1].data, { state: "running" });
  back.created_at = "2100-01-01T00:00:00Z";
  assert.equal((await tested(two.id)).go, false);
  assert.equal((await row(two.id)).state, "failed");
  assert.match((await row(two.id)).stages.golive?.note ?? "", /rolled back/);
});

test("the gate opens while a version is still being built, and a rollback since then still keeps it off", async () => {
  set(false, false);
  assert.equal((await send({ action: "base" })).holds, false);
  const one = await open();
  assert.deepEqual([(await send({ action: "gate", id: one.id })).go, (await send({ action: "merged", sha: sha("a"), prs: [] })).started], [true, true]);
  await live(one.id);
  const two = await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] });
  assert.equal((await send({ action: "gate", id: two.id })).go, true);
  releases.push({ ...releases[0], id: 3, created_at: "2100-01-01T00:00:00Z", data: { ...releases[0].data, kind: "rollback", state: "live" } });
  assert.equal((await send({ action: "promote", id: two.id })).stopped, true);
  assert.equal((await row(two.id)).state, "failed");
  set(true, true);
  assert.equal((await send({ action: "merged", sha: sha("c"), prs: [] })).holds, true);
});

test("a version whose live check failed can be rolled back to the one before", async () => {
  const one = await open();
  await tested(one.id);
  await live(one.id);
  const two = await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] });
  await tested(two.id);
  await send({ action: "stage", id: two.id, stage: "golive", ...passed });
  await send({ action: "stage", id: two.id, stage: "live", status: "failed", suites: [] });
  const l = await all();
  assert.equal(serving(l, "home")?.id, two.id);
  assert.deepEqual(rollbackTargets(l, "home").map((c) => c.id), [one.id]);
  assert.ok(besideFailed(l[0]));
});

test("an approved version built again keeps its answer and goes live once its tests pass again", async () => {
  const reasons = [{ key: "data/0009_x.sql", text: "It removes stored data." }];
  const { id } = await open({ reasons });
  await tested(id);
  Object.assign(releases[0].data, { state: "approved", decision: { answer: "approved", by: "x", at, note: "" } });
  const again = await open({ reasons });
  assert.deepEqual([again.id, again.skip], [id, false]);
  assert.equal((await tested(id)).go, true);
});

const row1 = async () => row(1);
const beside = (c = "a") => send({ action: "beside", sha: sha(c), run: "https://github.com/x/y/actions/runs/1" });
const broken = { status: "failed", suites: [{ name: "Browser tests", passed: 8, failed: 1, problems: [{ title: "Sign in" }] }] };

test("tests switched off: it goes live without them, and only the live check runs, beside it", async () => {
  settings = []; // nobody has touched the switches
  const { id } = await open();
  assert.equal((await send({ action: "gate", id })).go, true);
  assert.deepEqual((await send({ action: "stage", id, stage: "golive", ...passed })).beside, { live: true, tests: false });
  const c = await row1();
  assert.deepEqual([c.state, c.release, c.stages.live?.status, c.late, c.stages.test], ["live", 1, "waiting", undefined, undefined]);
  assert.equal(ticket("home-1").status, "done");
  assert.deepEqual([(await beside()).live, (await beside()).live], [true, false], "one run gets it, a second doesn't");
  await send({ action: "stage", id, stage: "live", ...passed });
  assert.equal((await row1()).stages.live?.status, "passed");
  settings = [{ app: "home", tests: false, holds: true, live: false }];
  const two = await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] });
  assert.equal((await send({ action: "gate", id: two.id })).go, true, "holds means nothing while tests are off");
  assert.deepEqual((await send({ action: "stage", id: two.id, stage: "golive", ...passed })).beside, { live: false, tests: false });
});

test("only a change that can lose stored data waits; a founder check is a note", async () => {
  set(false, false);
  const { id } = await open({ reasons: [{ key: "pr-1", text: "Look." }], check: "Open the page" });
  assert.equal((await send({ action: "gate", id })).go, true);
  assert.equal((await row1()).check, "Open the page");
});

test("switched off or not, a change that can lose stored data still waits", async () => {
  set(false, false);
  const { id } = await open({ reasons: [{ key: "data/0009_x.sql", text: "Look." }] });
  assert.equal((await send({ action: "gate", id })).go, false);
  assert.equal((await row1()).state, "held");
});

test("tests beside the release: live at once, tickets close when they pass", async () => {
  set(true, false);
  const { id } = await open();
  await send({ action: "gate", id });
  assert.deepEqual((await send({ action: "stage", id, stage: "golive", ...passed })).beside, { live: true, tests: true });
  assert.deepEqual([(await row1()).state, ticket("home-1").status], ["live", "doing"]);
  assert.equal((await beside()).tests, true);
  await send({ action: "late", id, ...passed });
  assert.deepEqual([(await row1()).late?.status, ticket("home-1").status], ["passed", "done"]);
});

test("a failure beside the release alerts, undoes nothing, and stands until a newer version is live", async () => {
  set(true, false);
  const { id } = await open();
  await send({ action: "gate", id });
  await send({ action: "stage", id, stage: "golive", ...passed });
  await beside();
  await send({ action: "late", id, ...broken });
  const c = await row1();
  assert.deepEqual([c.state, besideFailed(c), ticket("home-1").status], ["live", true, "doing"]);
  const mail = buildAlert(c, "beside", "https://x.test");
  assert.match(mail.subject, /CHG-1 is live, but a test failed \(HOME-1/);
  assert.match(mail.text, /Sign in/);
  assert.match(mail.text, /Open it to roll back/);
  const two = await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] });
  assert.equal((await send({ action: "gate", id: two.id })).go, true, "the next release doesn't wait");
  await send({ action: "stage", id: two.id, stage: "golive", ...passed });
  assert.equal(besideFailed(await row1()), false);
});

test("settings are fixed when the release starts; unreadable ones are as the last release found them", async () => {
  set(true, false);
  await open();
  set(true, true);
  assert.equal((await send({ action: "gate", id: 1 })).go, true);
  settings = null;
  const two = await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] });
  assert.deepEqual((await row(two.id)).settings, { tests: true, holds: false, live: true });
});

test("an app that holds only on a short set still runs its full set beside the release", async () => {
  const { id } = await open({ shortSet: true });
  assert.equal((await send({ action: "gate", id })).status, 409);
  await tested(id);
  assert.equal((await send({ action: "stage", id, stage: "golive", ...passed })).beside.tests, true);
});

/* Signals that never come: each wait ends by itself. */
const later = (min: number) => handleReport("home", { action: "next" }, new Date(Date.now() + min * 60_000));

test("no signal after going live: the portal checks the live site itself, once", async () => {
  set(false, false);
  const { id } = await open();
  await send({ action: "gate", id });
  await send({ action: "stage", id, stage: "golive", ...passed });
  await later(5);
  assert.equal((await row1()).stages.live?.status, "waiting");
  await later(11);
  const s = (await row1()).stages.live;
  assert.deepEqual([s?.status, s?.note], ["passed", "Checked by the portal."]);
  assert.equal((await beside()).live, false);
});

test("tests beside a release that never start, or never finish, count as failed", async () => {
  set(true, false, false);
  const { id } = await open();
  await send({ action: "gate", id });
  await send({ action: "stage", id, stage: "golive", ...passed });
  assert.deepEqual((await later(3)).body, { ok: true, approved: [], busy: false, beside: [sha("a")], recheck: [] });
  await later(20);
  assert.deepEqual([(await row1()).late?.status, (await row1()).late?.note], ["failed", "It didn't start."]);
  assert.equal((await beside()).tests, true, "they can still be started");
  await later(60);
  assert.equal((await row1()).late?.status, "running");
  await later(100);
  assert.equal((await row1()).late?.note, "It stopped without a result.");
});

test("no signal to start a release: the merge is told so, and the founder after a while", async () => {
  const about = { title: "A change", sha: sha("a"), tickets: ["home-1"], fixes: [] };
  await handleReport("home", report.parse({ action: "checks", pr: 1, status: "passed", ...about }));
  const merged = () => send({ action: "merged", sha: sha("a"), prs: [{ n: 1, title: "A change" }] });
  assert.equal((await merged()).started, false);
  await later(20);
  assert.equal((await row1()).state, "proposed");
  await later(26);
  assert.deepEqual([(await row1()).state, (await row1()).stages.golive?.note], ["failed", "It was merged, but its release never started."]);
  await open();
  assert.deepEqual([(await merged()).started, (await row1()).state], [true, "running"], "a late start carries on with the same change request");
});

test("an approval nobody carried out: found on the live site, or said once", async () => {
  set(false, false);
  const { id } = await open({ reasons: [{ key: "data/0009_x.sql", text: "Look." }] });
  await send({ action: "gate", id });
  releases[0].data.state = "approved"; // no hosting key, so only the pipeline can carry it out
  shows = "b";
  await later(11);
  const c = await row1();
  assert.deepEqual([c.state, !!c.told], ["approved", true]);
  assert.match(buildAlert(c, "slow", "https://x.test").subject, /approved, but not live yet/);
  shows = "a";
  await later(200);
  assert.deepEqual([(await row1()).state, (await row1()).release], ["live", 1]);
});

test("a pipeline from before the switches keeps running its tests first", async () => {
  settings = [];
  const { id } = await open({ settings: false });
  assert.equal((await row1()).settings, undefined);
  assert.equal((await send({ action: "gate", id })).status, 409);
});

test("one change request a day for an app, with every release of that day in it", async () => {
  set(false, false);
  const go = async (id: number) => {
    await send({ action: "gate", id });
    await send({ action: "stage", id, stage: "golive", ...passed });
  };
  await send({ action: "checks", pr: 9, status: "running", title: "Later", sha: sha("9"), tickets: [], fixes: [] });
  await go((await open()).id);
  await go((await open({ sha: sha("b"), prs: [{ n: 2, title: "B" }] })).id);
  const asks = await open({ sha: sha("c"), prs: [{ n: 3, title: "C" }], reasons: [{ key: "data/0010_x.sql", text: "Look." }] });
  await send({ action: "gate", id: asks.id });
  const l = groups(await all());
  assert.deepEqual(l.map((g) => [g.id, g.releases.map((c) => c.release), g.state]).sort(), [[2, [2, 1], "Live now"], [4, [undefined], "Needs your answer"]]);
  assert.equal(nameOf(await row(3)), "CHG-2");
  assert.equal(nameOf(await row1()), "", "a pull request has none yet");
  assert.match(String(ticket("home-1").activity!.at(-2)!.text), /CHG-2 \(v2\)/);
  const five = await open({ sha: sha("d"), prs: [{ n: 4, title: "D" }] });
  assert.equal((await row(five.id)).group, 2, "an ordinary release goes in the day's one");
  assert.deepEqual([(await row(asks.id)).state, (await row(asks.id)).group], ["superseded", 2]);
});

test("the day is the founder's, not the server's", async () => {
  await open();
  const day = (d: Date) => d.toISOString().slice(0, 10);
  const l = await all();
  assert.equal(groupFor(l, "home", 7, [], new Date(), day), 1);
  assert.equal(groupFor(l, "home", 7, [], new Date(Date.now() + 86_400_000), day), 7);
  assert.equal(groupFor(l, "ark", 7, [], new Date(), day), 7);
});

test("which version is live, and which to go back to, follow when they went live, not when their pull requests were opened", async () => {
  set(false, false);
  await send({ action: "checks", pr: 9, status: "passed", title: "Opened first", sha: sha("9"), tickets: [], fixes: [] });
  const go = async (over: object) => {
    const { id } = await open(over);
    await send({ action: "gate", id });
    await send({ action: "stage", id, stage: "golive", ...passed });
    const r = releases.find((x) => x.id === id)!;
    r.data.liveAt = new Date(Date.now() - (10 - r.data.release!) * 60_000).toISOString();
  };
  await go({ sha: sha("a"), prs: [{ n: 1, title: "A" }] });
  await go({ sha: sha("b"), prs: [{ n: 9, title: "Opened first" }] });
  assert.deepEqual([serving(await all(), "home")?.release, serving(await all(), "home")?.id], [2, 1]);
  await go({ sha: sha("c"), prs: [{ n: 3, title: "C" }] });
  assert.deepEqual(rollbackTargets(await all(), "home").map((c) => c.release), [2, 1]);
});

test("a pull request that can lose stored data asks before it is merged, and its release then asks nothing", async () => {
  set(false, false);
  const reasons = [{ key: "data/0009_x.sql-aaaaaaaaaaaa", text: "It removes stored data." }];
  const ask = (over = {}) => send({ action: "data", pr: 1, title: "A", sha: sha("1"), tickets: [], fixes: [], reasons, data: "breaking", ...over });
  assert.equal((await ask()).approved, false);
  assert.ok(waits(await row1()));
  assert.deepEqual(needAnswer(await all()).map((c) => c.id), [1]);
  assert.match(alertWords(await row1()).what, /Nothing has been changed yet/);
  assert.deepEqual((await send({ action: "next" })).recheck, []);

  assert.deepEqual(await answer(1, "approved", "", "x"), { ok: true });
  assert.equal((await row1()).state, "proposed");
  assert.deepEqual((await send({ action: "next" })).recheck, [1]);
  assert.equal((await ask()).approved, true);
  assert.deepEqual((await send({ action: "next" })).recheck, []);

  const { id } = await open({ reasons, data: "breaking" });
  assert.equal(id, 1);
  assert.equal((await send({ action: "gate", id })).go, true);
});

test("the answer covers only the file it was given for, and a no isn't asked again", async () => {
  set(false, false);
  const ask = (hash: string) => send({ action: "data", pr: 1, title: "A", sha: sha("1"), tickets: [], fixes: [], reasons: [{ key: `data/0009_x.sql-${hash}`, text: "It removes stored data." }], data: "breaking" });
  await ask("a");
  await answer(1, "approved", "", "x");
  assert.equal((await ask("b")).approved, false, "edited since");
  assert.ok(waits(await row1()));
  await answer(1, "rejected", "", "x");
  assert.equal((await ask("b")).approved, false);
  assert.ok(!waits(await row1()));
  const { id } = await open({ reasons: [{ key: "data/0009_x.sql-b", text: "It removes stored data." }], data: "breaking" });
  assert.equal((await send({ action: "gate", id })).go, false, "merged anyway, it still doesn't go live");
});
