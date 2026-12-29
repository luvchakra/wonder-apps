import { spawn } from "node:child_process";
import { startTestDb } from "./test-db.mjs";
const db = await startTestDb();
const p = spawn("node_modules/.bin/next", ["dev", "-p", process.argv[2]], { stdio: "inherit", env: { ...process.env, NODE_ENV: "development", DASHBOARD_DEMO: "1", WONDERAPPS_SUPABASE_URL: db.url, WONDERAPPS_SUPABASE_PUBLISHABLE_KEY: "test" } });
const end = async () => { p.kill("SIGTERM"); await db.stop(); process.exit(0); };
for (const s of ["SIGINT", "SIGTERM"]) process.on(s, () => void end());
p.once("exit", end);
