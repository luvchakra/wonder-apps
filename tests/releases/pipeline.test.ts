import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { buildState, dataChange, founderCheck, rollbackWarning, jobSuite, lastNightly, mayMerge, pullsIn, readSuite, skipsBuild, ticketsIn } from "../../scripts/release.mjs";

test("tickets: every one mentioned, and only those it says it fixes", () => {
  assert.deepEqual(ticketsIn("Fixes HUB-12, HUB-13 and hub-14.\nRefs HUB-20. See PR-9 and SHA-256."), { tickets: ["hub-12", "hub-13", "hub-14", "hub-20"], fixes: ["hub-12", "hub-13", "hub-14"] });
  assert.deepEqual(ticketsIn("Prefixes HOME-1 is not a fix"), { tickets: ["home-1"], fixes: [] });
});

test("new text in a wording table is no loss; anything else about it still is", () => {
  const w = ["email_templates", "settings.footer"];
  for (const ok of ["update public.email_templates set body = 'delete from x' where key = 'a';", "insert into email_templates (key, body) values ('a', 'b') on conflict (key) do update set body = excluded.body;", "do $$ begin update email_templates set body = 'x'; end $$;", "update settings set footer = 'x';"]) {
    assert.deepEqual(dataChange(ok, w), [], ok);
    assert.equal(dataChange(ok).length, 1, ok);
  }
  for (const asks of ["delete from email_templates;", "alter table email_templates drop column body;", "update email_templates_sent set body = 'x';", "update settings set footer = 'x', price = 1;", "update accounts set email = 'x';", "with a as (update accounts set email = 'x' returning 1) update email_templates set body = 'x';"]) assert.equal(dataChange(asks, w).length, 1, asks);
});

test("founder check: its steps, and nothing when it says none", () => {
  assert.equal(founderCheck("## What\nx\n\nFounder check:\n1. Open /contact\n2. Send a message\n\nMore text"), "1. Open /contact\n2. Send a message");
  assert.equal(founderCheck("**Founder check:** look at the price"), "look at the price");
  for (const none of ["", "No heading", "Founder check: none", "Founder check:\n\nOther"]) assert.equal(founderCheck(none), "", none);
});

test("rollback warning: read like the founder check, beside it", () => {
  const body = "Founder check: none\n\nRollback warning: Open sign-in\nin Settings first.\n\nMore";
  assert.deepEqual([rollbackWarning(body), founderCheck(body), rollbackWarning("Rollback warning: none"), rollbackWarning("x")], ["Open sign-in\nin Settings first.", "", "", ""]);
});

test("a migration that removes or changes stored data is found; comments and function bodies don't count", () => {
  assert.deepEqual(dataChange("create table a (id int);\n-- drop table b\ncreate function f() returns void as $$ begin delete from x; end $$ language plpgsql;"), []);
  assert.equal(dataChange("alter table a drop column b;").length, 1);
  assert.equal(dataChange("ALTER TABLE a ALTER COLUMN b TYPE bigint; truncate c;").length, 2);
  // Rights and names of functions aren't data; a DO block runs at once.
  assert.deepEqual(dataChange("revoke insert, delete, truncate on a from anon;\nalter function f() rename to g;\ncreate trigger t after insert or update on a execute function f();\ncomment on table a is 'drop table; b';"), []);
  assert.equal(dataChange("do $$ begin delete from a; end $$;").length, 1);
  assert.equal(dataChange("alter table a rename to b;").length, 1);
});

test("dropped, renamed and retyped columns are found however they are written", () => {
  const [gone, renamed, typed] = ["removes stored data or its structure", "renames stored data", "changes the type of stored data"];
  for (const [sql, what] of [
    ["alter table t drop a;", gone],
    ["alter table if exists only public.t drop if exists a cascade;", gone],
    ['alter table "My table" add b int, drop "a";', gone],
    ["drop materialized view v;", gone],
    ["drop owned by someone;", gone],
    ["alter table t rename a to b;", renamed],
    ["alter type mood rename value 'ok' to 'fine';", renamed],
    ["alter table t alter a type bigint;", typed],
    ["alter table t add c int, alter a set data type bigint;", typed],
  ]) assert.deepEqual(dataChange(sql), [what], sql);
  for (const sql of [
    "alter table t drop constraint t_a_check, add constraint t_a_check check (a in (1, 2));",
    "alter table t rename constraint x to y;",
    "alter table t alter column a drop default, alter b drop not null;",
    "alter table t add a int;\nupdate t set a = 1;",
    "drop index i; drop function f();",
    "alter table backdrop add a int; alter table t drop  constraint x;",
  ]) assert.deepEqual(dataChange(sql), [], sql);
});

test("SQL that a migration runs through a function of its own, or writes as text, is looked into", () => {
  const f = "create or replace function private.tidy(n int) returns void language plpgsql as $$ declare i int; begin if n > 1 then alter table t drop a; end if; end $$;\n";
  assert.deepEqual(dataChange(f), []);
  assert.deepEqual(dataChange(`${f}grant execute on function private.tidy(int) to someone;`), []);
  assert.equal(dataChange(`${f}select private.tidy(1);`).length, 1);
  assert.equal(dataChange(`${f}do $x$ begin perform private.tidy(1); end $x$;`).length, 1);
  assert.equal(dataChange(`create function b() returns void as $$ begin perform private.tidy(2); end $$ language plpgsql;\n${f}select b();`).length, 1, "one calls the other");
  assert.equal(dataChange(`${f}do $x$ begin execute 'select private.tidy(3)'; end $x$;`).length, 1);
  const rights = "do $x$ declare f text; begin foreach f in array array['private.tidy(int)'] loop execute format('revoke all on function %s from public', f); execute 'grant execute on function private.tidy(int) to someone'; end loop; end $x$;";
  assert.deepEqual(dataChange(f + rights), [], "a quoted name isn't a call");
  for (const run of [
    "insert into b select private.tidy(1);",
    "create table n (x int); update n set x = private.tidy(1);",
    "create table n as select private.tidy(1);",
    "do $x$ declare f text; begin foreach f in array array['private.tidy(1)'] loop execute 'select ' || f; end loop; end $x$;",
    "do $x$ declare f text; begin foreach f in array array['private.tidy(1)'] loop execute format('select %s', f); end loop; end $x$;",
  ]) assert.deepEqual(dataChange(f + run), ["removes stored data or its structure"], run);
  assert.equal(dataChange("do $$ begin execute 'drop table a'; end $$;").length, 1);
  assert.equal(dataChange("do $$ declare r record; begin for r in select 1 loop execute format('alter table %I drop a', r.x); end loop; end $$;").length, 1);
  assert.deepEqual(dataChange("do $$ begin raise notice 'drop table a'; execute 'create index i on t (a)'; end $$;"), ["removes stored data or its structure"], "in doubt it asks");
  assert.deepEqual(dataChange("create function loops() returns void as $$ begin perform loops(); delete from a; end $$ language plpgsql; select loops();"), ["deletes stored rows"]);
});

test("an update that overwrites stored values is found; filling a new column isn't one", () => {
  assert.deepEqual(dataChange("update a set b = 'x; y' where c = 1;"), ["overwrites stored values"]);
  assert.deepEqual(dataChange("alter table a add column if not exists b text;\nupdate public.a as t set b = coalesce(c, d) from e where e.id = t.id;"), []);
  assert.equal(dataChange("alter table a add column b text;\nupdate a set b = 1, c = 2;").length, 1);
  assert.equal(dataChange("insert into a (b) values ('update a set b = 1');").length, 0);
  // Adding rows and overwriting the ones already there.
  const upsert = "insert into public.a (id, b) values (1, 'x') on conflict (id) do ";
  assert.deepEqual(dataChange(`${upsert}update set b = excluded.b where a.b is null;`), ["overwrites stored values"]);
  assert.deepEqual(dataChange(`${upsert}nothing;`), []);
  assert.deepEqual(dataChange(`create table public.a (id int, b text);\n${upsert}update set b = excluded.b;`), []);
  assert.equal(dataChange(`create table if not exists public.a (id int, b text);\n${upsert}update set b = excluded.b;`).length, 1);
  assert.deepEqual(dataChange(`alter table public.a add column b text;\n${upsert}update set b = excluded.b;`), []);
  assert.equal(dataChange("merge into a using c on a.id = c.id when matched then update set b = c.b when not matched then insert values (c.id);").length, 1);
  assert.equal(dataChange("do $$ begin update a set b = 1; end $$;").length, 1);
});

test("reports: JUnit and Playwright are counted the same way, with the first failures", () => {
  const junit = readSuite("Unit", `<testsuites><testcase name="a &gt; b" time="1.2" classname="test"/><testcase name="bad &quot;x&quot;" time="0.9" classname="test"><failure type="t" message="1 !== 2">stack</failure></testcase><testcase name="s" time="0"><skipped/></testcase></testsuites>`);
  assert.deepEqual([junit.passed, junit.failed, junit.notRun, junit.seconds, junit.problems], [1, 1, 1, 2, [{ title: 'bad "x"', error: "1 !== 2" }]]);
  const spec = (title: string, status: string, message?: string) => ({ title, tests: [{ status, results: [{ status: "x", error: message && { message } }] }] });
  const pw = readSuite("Browser", JSON.stringify({ stats: { duration: 61_000 }, suites: [{ title: "a.spec.ts", specs: [spec("ok", "expected"), spec("late", "flaky"), spec("no", "unexpected", "\u001b[31mTimed\u001b[0m out"), spec("off", "skipped")] }] }));
  assert.deepEqual([pw.passed, pw.failed, pw.flaky, pw.notRun, pw.seconds], [2, 1, 1, 1, 61]);
  assert.deepEqual(pw.problems, [{ title: "a.spec.ts, no", error: "Timed out" }]);
});

test("a pull request's jobs become one suite, without the reporting jobs", () => {
  const s = jobSuite({ unit: { result: "success" }, lint: { result: "failure" }, "report-start": { result: "failure" }, x: { result: "skipped" } });
  assert.deepEqual([s.passed, s.failed, s.problems[0].title], [1, 1, "lint"]);
});

test("a merge is skipped only when the app's own build rule says so", () => {
  const repo = mkdtempSync(join(tmpdir(), "skips-"));
  execFileSync("bash", ["-c", "git init -q && for i in 1 2; do git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -q --allow-empty -m $i; done"], { cwd: repo });
  const rule = (c: string) => JSON.stringify({ ignoreCommand: c });
  assert.equal(skipsBuild("{}", repo), false);
  assert.equal(skipsBuild(rule('[ "$VERCEL_ENV" = production ] && [ ${#VERCEL_GIT_PREVIOUS_SHA} = 40 ] && [ ${#VERCEL_GIT_COMMIT_SHA} = 40 ]'), repo), true);
  assert.equal(skipsBuild(rule('[ "$VERCEL_GIT_PREVIOUS_SHA" = built ]'), repo, "built"), true);
  assert.equal(skipsBuild(rule("exit 1"), repo), false);
  assert.equal(skipsBuild(rule("no-such-command"), repo), false);
});

test("pull requests are found in squashed titles and in merge commits", () => {
  assert.deepEqual(pullsIn("Add a page (#12)\nMerge pull request #13 from x/y\nMentions #14 only\nAdd a page (#12)"), [12, 13]);
});

test("a build is made when it is done or held for the gate; a dropped one isn't a failure", () => {
  const says = (state: string, description: string, name?: string) => buildState([{ context: "Vercel", state, description }], name);
  assert.equal(says("pending", "Waiting for checks to complete"), "built");
  assert.equal(says("success", "Deployment has completed"), "built");
  assert.equal(says("pending", "Vercel is deploying your app"), "building");
  assert.equal(says("failure", "Deployment has failed"), "failed");
  assert.equal(says("error", "Deployment was canceled"), "canceled");
  assert.equal(says("failure", "Deployment has failed", "Vercel – live"), "building");
  assert.equal(buildState([{ context: "Release gate", state: "success", description: "completed" }]), "building");
});

test("after a red night a full run by hand lets merges go on; one of a few specs doesn't", () => {
  const night = (conclusion: string, display_title = "E2E nightly") => ({ conclusion, display_title });
  assert.equal(lastNightly([night("success"), night("failure")]), "success");
  assert.equal(lastNightly([night("success", "E2E, chosen specs"), night("cancelled"), night("failure")]), "failure");
  assert.equal(lastNightly([]), undefined);
});

test("only the owner's own green pull request merges by itself", () => {
  const pr = { draft: false, state: "open", base: { ref: "main" }, head: { repo: { full_name: "o/r" } }, user: { login: "o" } };
  const green = { checks: { result: "success" }, "Stored data": { result: "success" } };
  const why = (over: object = {}, needs: object = green, data = "none", nightly = "success") => mayMerge({ ...pr, ...over }, needs, data, nightly, "o/r");
  assert.equal(why(), "");
  assert.match(why({ draft: true }), /draft/);
  for (const over of [{ head: { repo: { full_name: "x/r" } } }, { head: { repo: null } }, { user: { login: "dependabot[bot]" } }]) assert.match(why(over), /owner/);
  for (const result of ["failure", "skipped", "cancelled", "missing"]) assert.match(why({}, { ...green, checks: { result } }), /not green: checks/);
  assert.match(why({}, {}), /nothing was checked/);
  assert.match(why({}, green, "additive"), /database/);
  assert.match(why({}, green, "none", "failure"), /nightly/);
});
