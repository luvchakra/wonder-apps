import { z } from "zod";

/**
 * One release of an app: one version on its way to an app's live site, from the pull request to the live
 * check. The pipeline (scripts/release.mjs, in each app's own GitHub workflow) reports; the rules for
 * what happens next are here, with no database or clock, so they can be tested.
 */
export const APPS = {
  hub: "WonderApps",
  home: "WonderHome",
  ark: "WonderArk",
  works: "WonderWorks",
  wise: "Ways of Wise",
  id: "WonderID",
  creator: "Wonder Creator",
} as const;
export type AppId = keyof typeof APPS;

export const STAGES = ["checks", "test", "candidate", "golive", "live"] as const;
export type StageId = (typeof STAGES)[number];
export const STAGE: Record<StageId, { label: string; what: string }> = {
  checks: { label: "Checks", what: "Unit tests, code checks and security checks, before the change is accepted." },
  test: { label: "Test site", what: "Unit and browser tests, with test data only. Runs when you switch automatic tests on." },
  candidate: { label: "Final check", what: "The exact version that will go live, tested before visitors can reach it. Only when tests may stop a release." },
  golive: { label: "Go live", what: "Moves to the live address by itself, or waits for your answer when it was marked for you or could lose stored data." },
  live: { label: "Live check", what: "A short check of the live site, just after going live. It never holds anything up." },
};

const text = (max: number) => z.string().trim().max(max);
const link = z.url({ protocol: /^https$/ }).max(500);
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const count = z.number().int().min(0).max(1_000_000);

const suite = z.object({
  name: text(80).min(1),
  passed: count,
  failed: count,
  /** Passed only on a second try. */
  flaky: count.default(0),
  notRun: count.default(0),
  seconds: z.number().min(0).max(100_000).optional(),
  problems: z.array(z.object({ title: text(300), error: text(600).default("") })).max(20).default([]),
});
export type Suite = z.infer<typeof suite>;

const stageStatus = z.enum(["running", "passed", "failed", "waiting"]);
const stage = z.object({ status: stageStatus, at: z.string(), ended: z.string().optional(), note: text(1000).optional(), suites: z.array(suite).max(12).optional(), run: link.optional(), site: link.optional() });
export type Stage = z.infer<typeof stage>;

/**
 * What runs around an app's releases. `tests`: the automatic tests run at all. `holds`: they may stop a
 * release; otherwise they run beside it. `live`: the live site is checked after going live, beside it.
 */
const settings = z.object({ tests: z.boolean(), holds: z.boolean(), live: z.boolean() });
export type Settings = z.infer<typeof settings>;
export const DEFAULTS: Settings = { tests: false, holds: false, live: true };

const reason = z.object({ key: z.string().regex(/^[\w./-]{1,160}$/), text: text(500).min(1) });
export type Reason = z.infer<typeof reason>;
const ticketIds = z.array(z.string().regex(/^[a-z]{1,30}-\d{1,6}$/)).max(40);
const dataChange = z.enum(["none", "additive", "breaking"]).default("none");
const pr = z.object({ n: z.number().int().min(1), title: text(300) });

/**
 * proposed: a pull request. approved: a yes, or a rollback, whose live check the pipeline still has to run.
 * live: what visitors see, one per app. past: was live until a newer version. superseded: never live, a newer version carries it.
 */
export const STATES = { proposed: "In review", running: "In the pipeline", held: "Needs your answer", approved: "Going live", live: "Live now", past: "Earlier version", failed: "Stopped", rejected: "Rejected", rolledback: "Rolled back", superseded: "Replaced", closed: "Dropped" } as const;
export type State = keyof typeof STATES;

export const change = z.object({
  kind: z.enum(["change", "rollback"]).default("change"),
  /** A rollback that was taken back: it puts the newer version on the live address again. */
  forward: z.boolean().optional(),
  title: text(300),
  /** The app's version number (12 is v12), given when it reaches the live address. A rollback has the number it went back to. */
  release: z.number().int().min(1).optional(),
  /** What it does to stored data. After a breaking change, the version before may not work any more. */
  data: dataChange,
  state: z.enum(Object.keys(STATES) as [State, ...State[]]),
  sha: sha,
  prs: z.array(pr).max(60),
  /** Every ticket it mentions, and those it says it fixes. */
  tickets: ticketIds,
  fixes: ticketIds,
  reasons: z.array(reason).max(40).default([]),
  /** What to look at before answering, one step per line. */
  check: text(4000).default(""),
  /** What has to be done before going back to a version older than this one. */
  warning: text(600).optional(),
  candidate: link.optional(),
  liveUrl: link.optional(),
  /** Where to put the version before this one back. */
  rollback: link.optional(),
  stages: z.partialRecord(z.enum(STAGES), stage),
  /** The app's settings when this release started (`holds` only with `tests`). Not set on changes from before the settings, whose tests held. */
  settings: settings.optional(),
  /** The app holds a release only for a short set of browser tests, so its full suite runs beside the release too. */
  shortSet: z.boolean().optional(),
  /** When its pull request was merged. Its release must start soon after. */
  mergedAt: z.string().optional(),
  /** Merged, but hosting builds nothing for it (only documents changed, say). It goes out with the next release. */
  unbuilt: z.boolean().optional(),
  /** The founder was told that its answer hasn't been carried out yet, or that its checks hung twice. */
  told: z.string().optional(),
  /** The automatic tests that run beside the release. */
  late: stage.optional(),
  /** `keys` are the reasons it answered. */
  decision: z.object({ answer: z.enum(["approved", "rejected"]), by: text(200), at: z.string(), note: text(2000), keys: z.array(z.string()).max(40).optional() }).optional(),
  /** Still a pull request, and it can't be merged before a person has answered. */
  asks: z.boolean().optional(),
  /** Answered with yes, and its red check hasn't been run again yet. */
  recheck: z.boolean().optional(),
  liveAt: z.string().optional(),
  replacedBy: z.number().int().optional(),
  /** The change request it belongs to: the number of the app's first release that day. One that needs an answer has its own. */
  group: z.number().int().min(1).optional(),
  log: z.array(z.object({ at: z.string(), by: text(200), text: text(2500) })).max(200),
});
export type Change = z.infer<typeof change>;
export type ChangeRow = Change & { id: number; app: AppId; version: number; createdAt: string; updatedAt: string };

export const versionName = (c: Pick<Change, "release">) => (c.release ? `v${c.release}` : "");
export const changeNumber = (id: number) => `CHG-${id}`;
/** A pull request has no change request until it is accepted. */
export const isComing = (c: Pick<Change, "state">) => c.state === "proposed" || c.state === "closed";
const groupId = (c: Pick<ChangeRow, "id" | "group">) => c.group ?? c.id;
/** "CHG-30", or nothing for a pull request. */
export const nameOf = (c: ChangeRow) => (isComing(c) ? "" : changeNumber(groupId(c)));
export const changePath = (c: ChangeRow) => `/dashboard/tickets/changes/${groupId(c)}?release=${c.id}`;
export const isApp = (v: string): v is AppId => Object.hasOwn(APPS, v);

/* ---------------------------------------------------------------- what the pipeline may send */

const evidence = { suites: z.array(suite).max(12).default([]), note: text(1000).optional(), run: link.optional(), site: link.optional() };
const about = { title: text(300).min(1), sha, tickets: ticketIds, fixes: ticketIds, reasons: z.array(reason).max(40).default([]), check: text(4000).default(""), warning: text(600).optional(), data: dataChange };
const id = z.number().int().min(1);

export const report = z.discriminatedUnion("action", [
  // From a pull request.
  z.object({ action: z.literal("checks"), pr: z.number().int().min(1), status: z.enum(["running", "passed", "failed"]), ...about, ...evidence }),
  // May this pull request be merged? Only one that can lose stored data asks.
  z.object({ action: z.literal("data"), pr: z.number().int().min(1), ...about }),
  // Its checks hung at GitHub, twice. Nothing is wrong with the change, but nothing will merge it either.
  z.object({ action: z.literal("stuck"), pr: z.number().int().min(1), sha, run: link.optional() }),
  z.object({ action: z.literal("dropped"), pr: z.number().int().min(1) }),
  // From the main branch.
  z.object({ action: z.literal("base") }),
  // Asked again and again just after a merge: did the release of this version start?
  z.object({ action: z.literal("merged"), sha, prs: z.array(pr).max(60), unbuilt: z.boolean().optional() }),
  z.object({ action: z.literal("open"), prs: z.array(pr).max(60), candidate: link.optional(), liveUrl: link.optional(), rollback: link.optional(), run: link.optional(), shortSet: z.boolean().default(false), settings: z.boolean().default(false), ...about }),
  z.object({ action: z.literal("stage"), id, stage: z.enum(STAGES), status: z.enum(["running", "passed", "failed"]), ...evidence }),
  z.object({ action: z.literal("gate"), id }),
  z.object({ action: z.literal("promote"), id }),
  z.object({ action: z.literal("abort"), id, note: text(1000).optional(), run: link.optional() }),
  z.object({ action: z.literal("next") }),
  // After going live: what should run beside this version? Then the results of the automatic tests.
  z.object({ action: z.literal("beside"), sha, run: link.optional() }),
  z.object({ action: z.literal("late"), id, status: z.enum(["passed", "failed"]), ...evidence }),
]);
export type Report = z.infer<typeof report>;
export const PR_ACTIONS: readonly Report["action"][] = ["checks", "data", "dropped"];

/* ---------------------------------------------------------------- the rules */

const PIPELINE = "Release pipeline";
/** Nothing heard for this long means the run died without saying so. */
export const STALE_MS = 90 * 60_000;
/** Still moving, or stopped with the change not live. A newer version replaces all of these. */
const UNFINISHED: readonly State[] = ["running", "held", "approved", "failed", "rejected"];

/** What runs beside a live version should have started by now, or an approval been carried out. After this the portal does it itself. */
export const START_MS = 10 * 60_000;
/** The tests beside a version that went live after an approval wait for GitHub's own clock, which can be hours late. */
export const LATE_MS = 6 * 60 * 60_000;
/** A merged change whose release hasn't been heard of for this long never started. */
export const MERGED_MS = 25 * 60_000;

export const isMoving = (c: Pick<Change, "state">) => c.state === "running" || c.state === "approved";
/** Waits for the founder's answer: before its merge, or (merged anyway) before it goes live. */
export const waits = (c: Pick<Change, "state" | "asks">) => c.state === "held" || (c.state === "proposed" && !!c.asks);
export const isStale = (c: Pick<ChangeRow, "state" | "updatedAt">, now: Date) => isMoving(c) && now.getTime() - Date.parse(c.updatedAt) > STALE_MS;

export function logged(c: Change, now: Date, line: string, by = PIPELINE): Change {
  return { ...c, log: [...c.log, { at: now.toISOString(), by, text: line }].slice(-200) };
}

const stamp = (before: Stage | undefined, patch: Patch, now: Date): Stage => {
  const at = before && before.status !== "passed" && before.status !== "failed" ? before.at : now.toISOString();
  return { ...patch, at, ended: patch.status === "passed" || patch.status === "failed" ? now.toISOString() : undefined };
};
type Patch = Omit<Partial<Stage>, "at" | "ended"> & { status: Stage["status"] };
export const withLate = (c: Change, patch: Patch, now: Date): Change => ({ ...c, late: stamp(c.late, patch, now) });
export function withStage(c: Change, s: StageId, patch: Patch, now: Date): Change {
  return { ...c, stages: { ...c.stages, [s]: stamp(c.stages[s], patch, now) } };
}

const sum = (l: Suite[] | undefined, k: "passed" | "failed" | "flaky" | "notRun") => (l ?? []).reduce((n, s) => n + s[k], 0);
/** "119 passed, 1 on a second try". Empty when the stage reported no tests. */
export function resultText(l: Suite[] | undefined): string {
  if (!l?.length) return "";
  const [failed, passed, flaky, notRun] = [sum(l, "failed"), sum(l, "passed"), sum(l, "flaky"), sum(l, "notRun")];
  return [failed && `${failed} failed`, `${passed} passed`, flaky && `${flaky} on a second try`, notRun && `${notRun} not run`].filter(Boolean).join(", ");
}

/**
 * Only what a rollback can't undo waits for a person: a database change that can lose stored data (founder's
 * decision, 2026-12-27). Everything else goes live by itself, with a note on the change request.
 */
export const asksFirst = (r: Reason) => r.key.startsWith("data/");

/** What a person must answer before it goes live: every such reason nobody has approved yet for this app. */
export function openReasons(c: ChangeRow, all: ChangeRow[]): Reason[] {
  const approved = new Set(all.filter((x) => x.app === c.app && x.decision?.answer === "approved").flatMap((x) => x.decision!.keys ?? x.reasons.map((r) => r.key)));
  return c.reasons.filter((r) => asksFirst(r) && !approved.has(r.key));
}

/** When its release started. */
const startOf = (c: ChangeRow) => c.stages.test?.at ?? c.stages.golive?.at ?? c.createdAt;
/**
 * The change request a release that starts now belongs to: the app's one of that day, or a new one with its own
 * number. `dayOf` gives the founder's calendar day. A release a person must answer always stands alone.
 */
export function groupFor(all: ChangeRow[], app: AppId, id: number, reasons: Reason[], now: Date, dayOf: (d: Date) => string): number {
  if (reasons.length) return id;
  const today = all.find((c) => c.app === app && c.id !== id && !isComing(c) && c.group && !c.reasons.length && c.state !== "superseded" && dayOf(new Date(startOf(c))) === dayOf(now));
  return today?.group ?? id;
}

export type Group = { id: number; app: AppId; /** Newest first. */ releases: ChangeRow[]; /** Never went live themselves: a newer version carries them. */ carried: ChangeRow[]; at: string; state: string };
/** The change requests, newest first, each with its releases. Pull requests aren't in one yet. */
export function groups(all: ChangeRow[]): Group[] {
  const by = new Map<number, ChangeRow[]>();
  for (const c of all) if (!isComing(c)) by.set(groupId(c), [...(by.get(groupId(c)) ?? []), c]);
  const stuck = new Set(problems(all).map((c) => c.id));
  return [...by].map(([id, l]) => {
    const releases = l.filter((c) => c.state !== "superseded").sort((a, b) => Date.parse(b.liveAt ?? startOf(b)) - Date.parse(a.liveAt ?? startOf(a)));
    const carried = l.filter((c) => c.state === "superseded");
    const first = (f: (c: ChangeRow) => boolean) => releases.find(f);
    const lead = first((c) => c.state === "held") ?? first((c) => stuck.has(c.id)) ?? first(isMoving) ?? first((c) => c.state === "live") ?? releases[0] ?? carried[0];
    const [newest] = releases.length ? releases : carried;
    return { id, app: l[0].app, releases, carried, at: newest.liveAt ?? startOf(newest), state: STATES[lead.state] };
  }).sort((a, b) => Date.parse(b.at) - Date.parse(a.at));
}

/** The changes a new version replaces: unfinished ones, and pull requests that are part of it. */
export const replacedBy = (all: ChangeRow[], app: AppId, keep: number | null, prs: number[]) =>
  all.filter((c) => c.app === app && c.id !== keep && (UNFINISHED.includes(c.state) || (c.state === "proposed" && c.prs.some((p) => prs.includes(p.n)))));

/** Its change request, if the pull request (or an earlier run of the same version) already has one. */
export function existing(all: ChangeRow[], app: AppId, versionSha: string, prs: number[]): ChangeRow | undefined {
  const mine = all.filter((c) => c.app === app);
  return mine.find((c) => c.sha === versionSha && c.state !== "proposed" && c.state !== "superseded") ?? mine.find((c) => c.state === "proposed" && c.prs.some((p) => p.n === prs.at(-1)));
}

/** Went live later first. Not by number: a pull request opened long ago can go live after newer ones. */
export const byLive = (a: ChangeRow, b: ChangeRow) => Date.parse(b.liveAt ?? b.createdAt) - Date.parse(a.liveAt ?? a.createdAt);
/** The version visitors get: the last one that reached the live address, whatever its live check said. */
export const serving = (all: ChangeRow[], app: AppId) => [...all].sort(byLive).find((c) => c.app === app && c.stages.golive?.status === "passed" && c.release && c.state !== "rolledback");
export const nextRelease = (all: ChangeRow[], app: AppId) => Math.max(0, ...all.filter((c) => c.app === app).map((c) => c.release ?? 0)) + 1;

/** The versions the live site can go back to, newest first: each one was live, and its live check didn't fail. */
export function rollbackTargets(all: ChangeRow[], app: AppId): ChangeRow[] {
  const now = serving(all, app);
  return all.filter((c) => c.app === app && c.kind === "change" && (c.state === "live" || c.state === "past") && c.stages.live?.status !== "failed" && c.release && now?.release && c.release < now.release).sort((a, b) => b.release! - a.release!);
}
/** What going back to `to` takes off the live site. */
export const undoneBy = (all: ChangeRow[], to: ChangeRow) => all.filter((c) => c.app === to.app && c.kind === "change" && (c.release ?? 0) > to.release! && ["live", "past", "failed"].includes(c.state));

/** After a rollback: the newest version it took off, which can be put back as it was. Nothing once another release is live. */
export function forwardTarget(all: ChangeRow[], app: AppId): ChangeRow | undefined {
  const now = serving(all, app);
  if (now?.kind !== "rollback") return undefined;
  return all.filter((c) => c.app === app && c.kind === "change" && c.state === "rolledback" && (c.release ?? 0) > now.release!).sort((a, b) => b.release! - a.release!)[0];
}
/** What putting `to` back brings to the live site again. */
export const broughtBy = (all: ChangeRow[], to: ChangeRow) => {
  const from = serving(all, to.app)?.release ?? 0;
  return all.filter((c) => c.app === to.app && c.kind === "change" && c.state === "rolledback" && (c.release ?? 0) > from && c.release! <= to.release!);
};

/** The rolled-back releases a new one brings back. */
export const bringsBack = (all: ChangeRow[], app: AppId, prs: number[]) => all.filter((c) => c.app === app && c.state === "rolledback" && c.prs.some((p) => prs.includes(p.n)));

/** The rollback, if there was one since this version was built. It may contain what was just taken off the live site, so putting it out would undo the rollback. */
export const overtaken = (all: ChangeRow[], c: ChangeRow) =>
  all.find((x) => x.app === c.app && x.kind === "rollback" && !x.forward && x.state !== "failed" && Date.parse(x.createdAt) > Date.parse(c.stages.test?.at ?? c.stages.golive?.at ?? c.createdAt));

/* ---------------------------------------------------------------- what the pages show */

/** Failed, and nothing newer has gone live since. */
export const problems = (all: ChangeRow[]) => all.filter((c) => c.state === "failed" && !all.some((x) => x.app === c.app && (x.state === "live" || x.state === "past") && Date.parse(x.liveAt ?? x.createdAt) > Date.parse(c.updatedAt)));
/** Something that ran beside the version visitors have now has failed: its automatic tests, or the check of the live site. */
export const besideFailed = (c: ChangeRow) => c.state === "live" && (c.late?.status === "failed" || c.stages.live?.status === "failed");
/** Does the full set of tests run beside this change, once it is live? */
export const testsBeside = (c: Change) => c.kind === "change" && !!c.settings?.tests && (!c.settings.holds || !!c.shortSet);
export const testsHold = (c: Change) => c.settings?.holds ?? true;
/** Waiting to start, or running, beside the version. */
export const besideOpen = (c: Change) => c.state === "live" && [c.late, c.stages.live].some((s) => s?.status === "running" || s?.status === "waiting");
/** How the automatic tests stand to a release: not run, run beside it, or run first and able to stop it. */
export type TestMode = "off" | "beside" | "required";
export const testMode = (s: Settings | undefined): TestMode => (!s ? "required" : !s.tests ? "off" : s.holds ? "required" : "beside");
/** What an app's switches say now. `saved` is newest first. */
export const settingsOf = (saved: (Settings & { app: string })[], app: AppId): Settings => {
  const s = saved.find((x) => x.app === app) ?? DEFAULTS;
  return { tests: s.tests, holds: s.holds, live: s.live };
};
/** The app's last release ran its tests first whatever the switches say: its pipeline doesn't know them yet. */
export const beforeSwitches = (all: ChangeRow[], app: AppId) => {
  const last = all.find((c) => c.app === app && c.kind === "change" && c.state !== "proposed" && c.state !== "closed" && c.state !== "superseded");
  return !!last && !last.settings;
};
export const needAnswer = (all: ChangeRow[]) => all.filter(waits);
export const broke = (c: Change): StageId | undefined => STAGES.find((s) => c.stages[s]?.status === "failed");
/** For one app: the changes on their way (furthest along first), and what is live now. */
export function appView(all: ChangeRow[], app: AppId) {
  const mine = all.filter((c) => c.app === app);
  const stuck = problems(mine);
  const order: State[] = ["held", "failed", "approved", "running", "proposed"];
  const active = mine.filter((c) => c.state === "proposed" || c.state === "held" || isMoving(c) || stuck.includes(c)).sort((a, b) => order.indexOf(a.state) - order.indexOf(b.state) || b.id - a.id);
  return { active, live: mine.find((c) => c.state === "live"), connected: mine.length > 0 };
}
