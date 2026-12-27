/**
 * A throwaway copy of the WonderApps database for one test run. Never the live one.
 *
 * Starts a temporary Postgres on this machine, applies every file in supabase/migrations/,
 * loads supabase/seed/content.json and made-up progress snapshots, and serves it with the same
 * REST layer the live database uses (PostgREST) at `<url>/rest/v1`. `stop()` deletes all of it.
 *
 * Needs the Postgres server programs (preinstalled on GitHub's Ubuntu machines; `PG_BIN` points
 * elsewhere). PostgREST is downloaded once into node_modules/.cache; `POSTGREST_BIN` overrides it.
 */
import { execFileSync, spawn } from "node:child_process";
import { createHash, randomBytes } from "node:crypto";
import { chmodSync, chownSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, renameSync, rmSync } from "node:fs";
import { createServer, request } from "node:http";
import { createServer as createTcpServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import pg from "pg";

const ROOT = fileURLToPath(new URL("..", import.meta.url));
const POSTGREST = {
  version: "v14.1",
  file: "postgrest-v14.1-linux-static-x86-64.tar.xz",
  sha256: "bdab6ab3389ca0d6c1f3b8363491674dbca71875c3f30261d92d8fecdde35277",
};

/** What a hosted project already has before the first migration runs. */
const PLATFORM_SQL = `
  create role anon nologin noinherit;
  create role authenticated nologin noinherit;
  create role authenticator login noinherit;
  grant anon, authenticated to authenticator;
  create schema extensions;
  create extension pgcrypto schema extensions;
  grant usage on schema public, extensions to anon, authenticated;
  alter default privileges in schema public grant all on tables to anon, authenticated;
  alter default privileges in schema public grant all on sequences to anon, authenticated;
  alter default privileges in schema public grant all on functions to anon, authenticated;
  create function public.rls_auto_enable() returns event_trigger language plpgsql as $$ begin end; $$;
`;

function postgresBin() {
  if (process.env.PG_BIN) return process.env.PG_BIN;
  const base = "/usr/lib/postgresql";
  const versions = existsSync(base) ? readdirSync(base).filter((v) => existsSync(join(base, v, "bin/initdb"))) : [];
  const newest = versions.sort((a, b) => Number(b) - Number(a))[0];
  if (!newest) throw new Error("No Postgres server programs found. Install Postgres, or set PG_BIN to its bin folder.");
  return join(base, newest, "bin");
}

function postgrestBin() {
  if (process.env.POSTGREST_BIN) return process.env.POSTGREST_BIN;
  const dir = join(ROOT, "node_modules/.cache/postgrest", POSTGREST.version);
  const bin = join(dir, "postgrest");
  if (existsSync(bin)) return bin;
  if (process.platform !== "linux" || process.arch !== "x64") {
    throw new Error("PostgREST is downloaded automatically on 64-bit Intel Linux only. Install it and set POSTGREST_BIN.");
  }
  mkdirSync(dir, { recursive: true });
  const work = mkdtempSync(join(dir, "download-"));
  try {
    const archive = join(work, POSTGREST.file);
    const url = `https://github.com/PostgREST/postgrest/releases/download/${POSTGREST.version}/${POSTGREST.file}`;
    execFileSync("curl", ["-sSfL", "--retry", "3", "-o", archive, url], { stdio: "inherit" });
    const sum = createHash("sha256").update(readFileSync(archive)).digest("hex");
    if (sum !== POSTGREST.sha256) throw new Error(`PostgREST download has the wrong checksum: ${sum}`);
    execFileSync("tar", ["-xJf", archive, "-C", work, "postgrest"]);
    chmodSync(join(work, "postgrest"), 0o755);
    renameSync(join(work, "postgrest"), bin);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
  return bin;
}

const freePort = () =>
  new Promise((resolve, reject) => {
    const s = createTcpServer().once("error", reject);
    s.listen(0, "127.0.0.1", () => {
      const { port } = s.address();
      s.close(() => resolve(port));
    });
  });

async function until(what, attempt, seconds = 30) {
  const deadline = Date.now() + seconds * 1000;
  for (;;) {
    try {
      return await attempt();
    } catch (e) {
      if (Date.now() > deadline) throw new Error(`${what} did not start in ${seconds}s: ${e.message}`);
      await new Promise((r) => setTimeout(r, 100));
    }
  }
}

/** Ten days of made-up tracker history per product, ending today, growing a little each day. */
function sampleSnapshots(slugs) {
  const out = [];
  slugs.forEach((slug, p) => {
    for (let day = 9; day >= 0; day--) {
      const rows = [1, 2, 3].map((m) => {
        const total = 20 + p * 5 + m;
        const done = total - 2 - day;
        return { id: `sample-${m}`, name: `Sample module ${m}`, total, done, partial: 1, notStarted: total - done - 1, setAside: 0, status: "In progress" };
      });
      const captured_on = new Date(Date.now() - day * 86_400_000).toISOString().slice(0, 10);
      out.push({ product_slug: slug, captured_on, source: "live", source_last_updated: captured_on, current_focus: "Sample focus", rows });
    }
  });
  return out;
}

/** Starts the database and resolves to `{ url, writeKey, stop }` (the key is made for this run). */
export async function startTestDb() {
  const bin = postgresBin();
  const postgrest = postgrestBin();
  const dir = mkdtempSync(join(tmpdir(), "wonderapps-test-db-"));
  const data = join(dir, "data");
  // Postgres refuses to run as root (cloud containers do), so it gets its own user there.
  const as = {};
  if (process.getuid?.() === 0) {
    const id = (flag) => Number(execFileSync("id", [flag, "postgres"], { encoding: "utf8" }));
    Object.assign(as, { uid: id("-u"), gid: id("-g") });
    chownSync(dir, as.uid, as.gid);
  }

  const children = [];
  let gateway;
  const stop = async () => {
    gateway?.close();
    for (const child of children.reverse()) {
      if (child.exitCode !== null || child.signalCode !== null) continue;
      const gone = new Promise((r) => child.once("exit", r));
      child.kill("SIGINT");
      await gone;
    }
    rmSync(dir, { recursive: true, force: true });
  };

  try {
    execFileSync(join(bin, "initdb"), ["-D", data, "-U", "postgres", "-A", "trust", "-E", "UTF8", "--no-sync"], { cwd: dir, stdio: ["ignore", "ignore", "inherit"], ...as });
    const [dbPort, restPort, port] = [await freePort(), await freePort(), await freePort()];
    children.push(
      spawn(join(bin, "postgres"), ["-D", data, "-p", String(dbPort), "-k", dir, "-c", "listen_addresses=127.0.0.1", "-c", "fsync=off", "-c", "log_min_messages=fatal"], { cwd: dir, stdio: ["ignore", "ignore", "inherit"], ...as }),
    );

    const connect = async () => {
      const client = new pg.Client({ host: "127.0.0.1", port: dbPort, user: "postgres", database: "postgres" });
      await client.connect();
      return client;
    };
    const db = await until("Postgres", connect);
    const writeKey = randomBytes(24).toString("base64url");
    try {
      await db.query(PLATFORM_SQL);
      const migrations = join(ROOT, "supabase/migrations");
      for (const file of readdirSync(migrations).filter((f) => f.endsWith(".sql")).sort()) {
        try {
          await db.query(readFileSync(join(migrations, file), "utf8"));
        } catch (e) {
          throw new Error(`Migration ${file} failed: ${e.message}`);
        }
      }
      await db.query(
        `insert into private.write_keys (name, sha256)
         select n, extensions.digest($1::text, 'sha256') from unnest(array['content', 'progress']) n
         on conflict (name) do update set sha256 = excluded.sha256`,
        [writeKey],
      );
      // Three channels the site shows (one is paused), one that is off and one of the app whose marketing is on hold.
      for (const [platform, app, mode] of [["youtube", "wonderworks", "on"], ["instagram", "wonderworks", "on"], ["youtube", "wonderark", "paused"], ["youtube", "wondercreator", "off"], ["youtube", "wonderid", "on"]]) {
        const data = { mode, handle: `sample-${app}`, url: `https://www.${platform}.com/sample-${app}`, note: "private note" };
        await db.query("insert into private.marketing_records (id, data, updated_by) values ($1, $2, 'sample')", [`account-${platform}-${app}`, data]);
      }
    } finally {
      await db.end();
    }

    children.push(
      spawn(postgrest, [], {
        stdio: ["ignore", "ignore", "inherit"],
        env: {
          PATH: process.env.PATH,
          PGRST_DB_URI: `postgres://authenticator@127.0.0.1:${dbPort}/postgres`,
          PGRST_DB_SCHEMAS: "public",
          PGRST_DB_ANON_ROLE: "anon",
          PGRST_SERVER_HOST: "127.0.0.1",
          PGRST_SERVER_PORT: String(restPort),
          PGRST_LOG_LEVEL: "crit",
        },
      }),
    );

    // The hosted database serves PostgREST under /rest/v1; this does the same.
    gateway = createServer((req, res) => {
      if (!req.url.startsWith("/rest/v1/")) return res.writeHead(404).end();
      const upstream = request(
        { host: "127.0.0.1", port: restPort, method: req.method, path: req.url.slice("/rest/v1".length), headers: req.headers },
        (r) => {
          res.writeHead(r.statusCode, r.headers);
          r.pipe(res);
        },
      );
      upstream.on("error", () => (res.headersSent ? res.destroy() : res.writeHead(502).end()));
      req.pipe(upstream);
    });
    await new Promise((resolve, reject) => gateway.once("error", reject).listen(port, "127.0.0.1", resolve));

    const url = `http://127.0.0.1:${port}`;
    const rpc = async (fn, body) => {
      const res = await fetch(`${url}/rest/v1/rpc/${fn}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
      if (!res.ok) throw new Error(`${fn} answered ${res.status}: ${await res.text()}`);
    };
    const docs = JSON.parse(readFileSync(join(ROOT, "supabase/seed/content.json"), "utf8"));
    // A made-up support line, so the tests see it whether or not the live site has one.
    docs.find((d) => d.kind === "site" && d.slug === "main").data.support = { text: "Sample support line.", label: "Support us", url: "https://pages.razorpay.com/sample-support" };
    await until("The REST layer", () => rpc("import_content_documents", { write_key: writeKey, docs }));
    const slugs = docs.filter((d) => d.kind === "tracker").map((d) => d.slug);
    for (const payload of sampleSnapshots(slugs)) await rpc("record_progress_snapshot", { write_key: writeKey, payload });
    return { url, dbUrl: `postgres://postgres@127.0.0.1:${dbPort}/postgres`, writeKey, stop };
  } catch (e) {
    await stop();
    throw e;
  }
}
