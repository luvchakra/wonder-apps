/**
 * Runs one job (docs/builder.md): starts the meter that holds the key, starts the agent as the user "builder" with
 * nothing of this process's settings, prints what it does, and writes report.json. The key is never printed, put on
 * a command line or handed to the agent.
 *
 *   JOB="…" LIMIT=5 MODEL=opus EFFORT=medium TEST=false ANTHROPIC_API_KEY=… node run.mjs <report.json>
 */
import { spawn } from "node:child_process";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { startMeter } from "./meter.mjs";

export const MOST = 15; // dollars for one run, whatever is asked for
const TURNS = 200;
const MINUTES = 45;

/** The limit asked for, held between 10 cents and MOST. Anything that isn't a number gets the usual 5 dollars. */
export function limitFrom(asked) {
  const n = Number(asked);
  return String(asked ?? "").trim() && Number.isFinite(n) ? Math.min(MOST, Math.max(0.1, n)) : 5;
}

/** A line for the public log. The mark in front keeps the log from reading it as a command to GitHub. */
export const logLine = (text) => String(text).split(/\r\n|\r|\n/).map((l) => `| ${l.slice(0, 400)}`).join("\n");

/**
 * What went wrong, in words, or nothing.
 * @param {{ end?: string, failed?: string, timedOut?: boolean }} state
 * @param {string} problem
 */
export function outcomeOf({ end, failed, timedOut }, problem) {
  if (timedOut) return `It was stopped after ${MINUTES} minutes.`;
  if (end === "success") return "";
  if (/credit balance is too low/i.test(problem)) return "The API credits are used up.";
  if (problem) return problem;
  if (end === "error_max_budget_usd") return "The limit for this run was reached.";
  if (end === "error_max_turns") return `It stopped after ${TURNS} steps.`;
  return failed || "It ended without a result.";
}

async function main([reportFile]) {
  const here = dirname(fileURLToPath(import.meta.url));
  const test = process.env.TEST === "true";
  const limit = limitFrom(process.env.LIMIT);
  let key = process.env.ANTHROPIC_API_KEY?.trim();
  delete process.env.ANTHROPIC_API_KEY;
  let standIn;
  if (test) {
    const { startStandIn, MADE_UP_KEY } = await import("./stand-in.mjs");
    key = MADE_UP_KEY;
    standIn = await startStandIn();
  }
  if (!key) throw new Error("There is no key: the secret CLAUDE_API_KEY is missing from this repository.");
  const job = process.env.JOB?.trim();
  if (!job) throw new Error("No job was given.");

  const meter = await startMeter({ key, limit, ...(standIn && { upstream: standIn.url }) });
  key = undefined;
  const settings = {
    ANTHROPIC_BASE_URL: meter.url,
    ANTHROPIC_API_KEY: meter.password, // opens only the meter, only while this run lasts
    CLAUDE_CODE_DISABLE_NONESSENTIAL_TRAFFIC: "1",
    CLAUDE_CODE_MAX_OUTPUT_TOKENS: "32000",
  };
  const agent = spawn(join(here, "as-builder.sh"), [...Object.entries(settings).map(([k, v]) => `${k}=${v}`), process.execPath, join(here, "agent.mjs")], {
    stdio: ["pipe", "pipe", "pipe"],
    env: { PATH: `${dirname(process.execPath)}:/usr/bin:/bin` },
  });
  agent.stdin.end(JSON.stringify({ job, model: process.env.MODEL || "opus", effort: process.env.EFFORT || "medium", dollars: limit, turns: TURNS }));
  const state = {};
  const stop = setTimeout(() => {
    state.timedOut = true;
    spawn("sudo", ["-n", "pkill", "-KILL", "-u", "builder"]);
  }, MINUTES * 60_000);

  let rest = "";
  agent.stdout.setEncoding("utf8").on("data", (c) => {
    const lines = (rest + c).split("\n");
    rest = lines.pop();
    for (const l of lines) {
      let step;
      try {
        step = JSON.parse(l);
      } catch {
        step = { text: l };
      }
      if (step.text) console.log(logLine(step.text));
      if (step.tool) console.log(logLine(`${step.tool}: ${step.on}`));
      if (step.end || step.failed) Object.assign(state, step);
    }
  });
  agent.stderr.setEncoding("utf8").on("data", (c) => console.log(logLine(c)));
  await new Promise((ok) => agent.on("close", ok));
  clearTimeout(stop);
  await meter.stop();
  await standIn?.stop();

  const { spent } = meter;
  const report = {
    job: job.slice(0, 2000),
    problem: outcomeOf(state, spent.problem),
    note: String(state.note ?? "").slice(0, 3000),
    steps: state.turns ?? 0,
    dollars: Math.ceil(spent.dollars * 100) / 100,
    limit,
    requests: spent.requests,
    test,
  };
  writeFileSync(reportFile, JSON.stringify(report, null, 2));
  console.log(logLine(`Cost: $${report.dollars.toFixed(2)} of $${limit}, ${report.requests} requests, ${report.steps} steps. ${report.problem || "Finished."}`));
}

if (import.meta.url === pathToFileURL(process.argv[1] ?? "").href) {
  main(process.argv.slice(2)).catch((e) => {
    console.log(`::error title=Builder::${String(e.message).replace(/[%\r\n]/g, " ")}`);
    process.exit(1);
  });
}
