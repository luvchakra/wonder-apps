/**
 * How much the builder may still spend: MONTH dollars in any 31 days, for all its runs together. Each run leaves its
 * cost in the name of a small file it keeps on GitHub; this adds them up. A run that left no cost counts as the most
 * a run may cost, and if GitHub doesn't answer nothing starts. Hands limit=<dollars> to the next step.
 *
 *   GITHUB_TOKEN=… LIMIT=5 node ledger.mjs
 */
import { appendFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { limitFrom, MOST } from "./run.mjs";

export const MONTH = 50;
const DAYS = 31;
const WAITING = ["queued", "pending", "waiting", "requested"];

/** Dollars spent by these runs. A run waiting its turn hasn't spent anything; a test never does. */
export function spentBy(runs, names, self) {
  const costs = new Map();
  for (const name of names) {
    const [, run, attempt, cents] = name.match(/^builder-cost-(\d+)-(\d+)-(\d+)$/) ?? [];
    if (run) costs.set(`${run}-${attempt}`, Number(cents) / 100);
  }
  let sum = 0;
  for (const r of runs) {
    if (String(r.id) === String(self) || /test without a key/.test(r.display_title) || r.conclusion === "skipped" || WAITING.includes(r.status)) continue;
    for (let a = 1; a <= (r.run_attempt ?? 1); a++) sum += costs.get(`${r.id}-${a}`) ?? MOST;
  }
  return Math.round(sum * 100) / 100;
}

async function all(path, key, enough) {
  const found = [];
  for (let page = 1; page <= 30; page++) {
    const res = await fetch(`${process.env.GITHUB_API_URL}/repos/${process.env.GITHUB_REPOSITORY}/actions/${path}${path.includes("?") ? "&" : "?"}per_page=100&page=${page}`, {
      headers: { Authorization: `Bearer ${process.env.GITHUB_TOKEN}`, Accept: "application/vnd.github+json" },
      signal: AbortSignal.timeout(30_000),
    });
    if (!res.ok) throw new Error(`GitHub answered ${res.status}, so it isn't known what was spent before.`);
    const items = (await res.json())[key];
    found.push(...items);
    if (items.length < 100 || enough?.(items)) return found;
  }
  throw new Error("Too many runs to add up.");
}

async function main() {
  const since = new Date(Date.now() - DAYS * 86_400_000).toISOString();
  const runs = await all(`workflows/builder.yml/runs?created=${encodeURIComponent(`>=${since}`)}`, "workflow_runs");
  const files = await all("artifacts", "artifacts", (items) => items.at(-1).created_at < since);
  const before = spentBy(runs, files.map((f) => f.name), process.env.GITHUB_RUN_ID);
  const left = Math.max(0, MONTH - before);
  const limit = Math.min(limitFrom(process.env.LIMIT), Math.floor(left * 100) / 100);
  console.log(`Spent in the last ${DAYS} days: $${before.toFixed(2)} of $${MONTH}. This run may cost $${limit.toFixed(2)}.`);
  if (limit < 0.1) throw new Error(`The $${MONTH} for ${DAYS} days are used up.`);
  appendFileSync(process.env.GITHUB_OUTPUT, `limit=${limit}\n`);
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main().catch((e) => {
    console.log(`::error title=Builder::${String(e.message).replace(/[%\r\n]/g, " ")}`);
    process.exit(1);
  });
}
