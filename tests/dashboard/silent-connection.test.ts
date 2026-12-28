import assert from "node:assert/strict";
import { connect, createServer, type AddressInfo, type Server, type Socket } from "node:net";
import { after, before, test } from "node:test";
import type { AppDashboard, MetricDef } from "../../src/lib/dashboard/types";

/** A connection that stops answering must cost one query a few seconds, not the whole reading. */

let stop: (() => Promise<void>) | undefined;
let line: Server;
const sockets: Socket[] = [];
let connections = 0;
let dbUrl = "";
let silent = 0;

before(async () => {
  const { startTestDb } = await import("../../scripts/test-db.mjs");
  const db = await startTestDb();
  stop = db.stop;
  dbUrl = db.dbUrl;
  const port = Number(new URL(db.dbUrl).port);
  // Stands between us and the database, and swallows a query on the first connection without closing it.
  line = createServer((from) => {
    const first = ++connections === 1;
    const to = connect(port, "127.0.0.1");
    sockets.push(from, to);
    from.on("data", (d) => {
      if (first && d.includes("silence")) silent++;
      if (!first || !silent) to.write(d);
    });
    to.on("data", (d) => from.write(d));
    for (const s of [from, to]) s.on("error", () => {});
    from.on("close", () => to.destroy());
    to.on("close", () => from.destroy());
  });
  await new Promise<void>((r) => line.listen(0, "127.0.0.1", r));
  process.env.SILENT_DATABASE_URL = `postgres://postgres@127.0.0.1:${(line.address() as AddressInfo).port}/postgres`;
});
after(async () => {
  for (const s of sockets) s.destroy();
  line?.close();
  await stop?.();
});

test("a query on a connection that went silent is given up and read again on a new one", { timeout: 30_000 }, async () => {
  const { readTotals } = await import("../../src/lib/dashboard/db");
  const app = { slug: "silent", envVar: "SILENT_DATABASE_URL" };
  assert.deepEqual(await readTotals(app, "SELECT 'silence' AS word"), [{ word: "silence" }]);
  assert.deepEqual([silent, connections], [1, 2]);
  // The new connection is kept, and the database's own errors don't cost it.
  assert.equal(await readTotals(app, "SELECT 1 FROM not_there"), "not_recorded");
  assert.match(String(await readTotals(app, "SELECT 1/0 AS x")), /division by zero/);
  assert.deepEqual(await readTotals(app, "SELECT 1 AS x"), [{ x: 1 }]);
  assert.equal(connections, 2);
});

test("a product whose queries run out of time is left alone after the second one", async () => {
  const { Client } = await import("pg");
  const { collectSnapshot } = await import("../../src/lib/dashboard/db");
  const { lastDays } = await import("../../src/lib/dashboard/window");
  const c = new Client({ connectionString: dbUrl });
  await c.connect();
  await c.query(`CREATE FUNCTION too_slow() RETURNS int LANGUAGE plpgsql AS $$
    BEGIN RAISE EXCEPTION 'canceling statement due to statement timeout' USING ERRCODE = 'query_canceled'; END $$`);
  process.env.SLOW_DATABASE_URL = dbUrl;
  const metric = (id: string, sql: string): MetricDef => ({ id, kind: "stat", section: "audience", label: id, format: "int", sql });
  const app = (metrics: MetricDef[]): AppDashboard => ({ slug: "slow", envVar: "SLOW_DATABASE_URL", oneAtATime: true, focus: "", activeDefinition: "", metrics });
  const [ok, slow] = ["SELECT 1 AS value", "SELECT too_slow() AS value"];

  const stopped = await collectSnapshot(app([metric("a", ok), metric("b", slow), metric("c", slow), metric("d", ok)]), lastDays(7, "Asia/Kolkata"));
  assert.deepEqual([stopped.status, stopped.results], ["unreachable", {}]);
  assert.match(stopped.note ?? "", /ran out of time/);
  // One slow query alone only leaves its own number out.
  const partly = await collectSnapshot(app([metric("a", ok), metric("b", slow), metric("d", ok)]), lastDays(7, "Asia/Kolkata"));
  assert.deepEqual([partly.status, partly.results.d.kind], ["partial", "stat"]);
  await c.end();
});
