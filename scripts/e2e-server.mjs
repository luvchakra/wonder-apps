#!/usr/bin/env node
/**
 * The server behind the end-to-end tests (started by playwright.config.ts): a throwaway database
 * (scripts/test-db.mjs), a production build that reads from it, and `next start`.
 *
 *   node scripts/e2e-server.mjs <port>     E2E_SKIP_BUILD=1 reuses the last build
 */
import { spawn } from "node:child_process";
import { startTestDb } from "./test-db.mjs";

const port = process.argv[2] ?? "3210";
const db = await startTestDb();
console.log(`Throwaway test database ready at ${db.url}`);

let running;
let stopping = false;
async function finish(code) {
  if (stopping) return;
  stopping = true;
  running?.kill("SIGTERM");
  await db.stop();
  process.exit(code);
}
for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => void finish(0));

const next = (...args) =>
  new Promise((resolve) => {
    running = spawn("node_modules/.bin/next", args, {
      stdio: "inherit",
      env: { ...process.env, WONDERAPPS_SUPABASE_URL: db.url, WONDERAPPS_SUPABASE_PUBLISHABLE_KEY: "test" },
    });
    running.once("exit", (code) => resolve(code ?? 1));
  });

const built = process.env.E2E_SKIP_BUILD ? 0 : await next("build");
await finish(built || (await next("start", "-p", port)));
