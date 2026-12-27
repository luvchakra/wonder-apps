import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { siteFiles, whyBuild } from "../../scripts/site-changed.mjs";

const repo = mkdtempSync(join(tmpdir(), "site-"));
const git = (...a: string[]) => execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: repo, encoding: "utf8" }).trim();
const commit = (file: string) => {
  mkdirSync(dirname(join(repo, file)), { recursive: true });
  writeFileSync(join(repo, file), String(Math.random()));
  git("add", "-A");
  git("commit", "-qm", file);
  return git("rev-parse", "HEAD");
};
git("init", "-q");
const why = (before: string, env = {}, more: string[] = [], now?: number) => whyBuild({ VERCEL_GIT_PREVIOUS_SHA: before, ...env }, more, repo, now);

test("only files that never reach the site are left out; anything unknown is built", () => {
  const quiet = ["docs/a.md", "README.md", ".github/workflows/ci.yml", "tests/a.test.ts", "e2e/a.spec.ts", "smoke/a.ts"];
  assert.deepEqual(siteFiles(quiet), []);
  const site = ["src/a.tsx", "src/content/page.md", "public/docs/a.pdf", "package-lock.json", "vercel.json", "supabase/migrations/1.sql", "docs/migrations/1.sql", "docsite/a.md", "scripts/site-changed.mjs"];
  assert.deepEqual(siteFiles(site), site);
  assert.deepEqual(siteFiles(["videos/a.mp4", "db/migrations/2.sql"], ["videos/", "db/"]), ["db/migrations/2.sql"]);
});

test("it compares with the version built last, so a site change whose build was dropped isn't lost", () => {
  const built = commit("src/a.ts");
  commit("docs/a.md");
  assert.equal(why(built), "");
  commit("src/b.ts");
  commit("docs/b.md");
  assert.equal(why(built), "src/b.ts");
  // Moved out of the site: a page is gone.
  const before = git("rev-parse", "HEAD");
  git("mv", "src/b.ts", "docs/b.ts");
  git("commit", "-qm", "move");
  assert.equal(why(before), "src/b.ts");
});

test("any doubt builds: nothing built before, an unknown commit, and a build no merge asked for", () => {
  const before = git("rev-parse", "HEAD");
  const now = commit("docs/c.md");
  for (const doubt of ["", "x", "f".repeat(40), now]) assert.notEqual(why(doubt), "", doubt);
  const later = Date.now() + 60 * 60_000; // a deploy hook on a commit that has been there for an hour
  assert.equal(why(before, {}, [], later), "no merge asked for this build");
  assert.equal(why(before, { RELEASE_CHECK: "1" }, [], later), "");
});

test("hosting asks this rule", () => {
  assert.equal(JSON.parse(readFileSync("vercel.json", "utf8")).ignoreCommand, "node scripts/site-changed.mjs");
});
