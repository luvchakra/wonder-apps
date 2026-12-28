import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { after, before, test } from "node:test";
import pg from "pg";
import { appCall } from "@/lib/emails/kinds";
import type { EmailRow } from "@/lib/emails/store";
import { byInbox } from "@/lib/emails/summary";

let db: { url: string; dbUrl: string; writeKey: string; stop: () => Promise<void> };
let c: pg.Client;
const key = randomBytes(32).toString("hex");
const ask = async (body: object, k = key) => {
  const { POST } = await import("@/app/api/app-emails/route");
  const r = await POST(new Request("https://example.test/api/app-emails", { method: "POST", headers: { authorization: `Bearer ${k}` }, body: JSON.stringify(body) }));
  return { status: r.status, ...((await r.json()) as { to?: string[]; app?: string }) };
};
const email = { id: "new-signup", category: "accounts", name: "New sign-up", subject: "New sign-up", about: "Someone signed up.", often: "Each time", to: ["App@example.invalid"] };

before(async () => {
  const { startTestDb } = (await import("../../scripts/test-db.mjs" as string)) as { startTestDb: () => Promise<typeof db> };
  db = await startTestDb();
  Object.assign(process.env, { WONDERAPPS_SUPABASE_URL: db.url, WONDERAPPS_SUPABASE_PUBLISHABLE_KEY: "test", PROGRESS_WRITE_KEY: db.writeKey, TICKET_EMAIL_TO: "setting@example.invalid", CONTACT_RECIPIENTS: "setting@example.invalid" });
  c = new pg.Client({ connectionString: db.dbUrl });
  await c.connect();
  await c.query("insert into private.email_app_keys (app, sha256) values ('ark', $1)", [createHash("sha256").update(key).digest("hex")]);
});
after(async () => {
  await c?.end();
  await db?.stop();
});

test("a saved address replaces the hosting setting, an empty one switches the email off, and both keep their history", async () => {
  const { routesFor, saveRoute, readEmails } = await import("@/lib/emails/store");
  const tickets = async () => (await routesFor("tickets")).tickets;
  const version = async () => (await readEmails()).rows.find((r) => r.kind === "hub:tickets")!.version;
  assert.deepEqual(await tickets(), { to: ["setting@example.invalid"], off: false });
  assert.equal((await saveRoute("hub:tickets", ["new@example.invalid"], 0, "t")).ok, true);
  assert.deepEqual(await tickets(), { to: ["new@example.invalid"], off: false });
  assert.equal((await saveRoute("hub:tickets", ["late@example.invalid"], 0, "t")).ok, false, "someone else saved first");
  assert.equal((await saveRoute("hub:tickets", [], await version(), "t")).ok, true);
  assert.deepEqual(await tickets(), { to: [], off: true });
  assert.equal((await c.query("select 1 from private.email_routes where kind = 'hub:tickets'")).rowCount, 2);
  assert.equal((await saveRoute("hub:contact", [], 0, "t")).ok, false, "the contact form always needs an address");
  assert.equal((await saveRoute("hub:sign-in", ["x@example.invalid"], 0, "t")).ok, false);
  assert.equal((await saveRoute("ark:unknown", ["x@example.invalid"], 0, "t")).ok, false);
});

test("when the database doesn't answer, emails go where the hosting setting says", async () => {
  const { routesFor } = await import("@/lib/emails/store");
  const real = globalThis.fetch;
  const err = console.error;
  console.error = () => {};
  globalThis.fetch = (async () => { throw new Error("down"); }) as typeof fetch;
  try {
    assert.deepEqual((await routesFor("tickets")).tickets, { to: ["setting@example.invalid"], off: false });
  } finally {
    globalThis.fetch = real;
    console.error = err;
  }
});

test("another app lists its emails and is told where each goes; the founder's address wins and is counted", async () => {
  const { readEmails, saveRoute } = await import("@/lib/emails/store");
  assert.equal((await ask({ emails: [email] }, "x".repeat(40))).status, 401);
  assert.equal((await ask({ send: "new-signup" }, "x".repeat(40))).status, 401);
  assert.equal((await ask({ send: "new-signup" })).status, 404);
  assert.equal((await ask({ emails: [email, { ...email, id: "confirm", fixed: "Goes to the account" }] })).app, "ark");
  assert.deepEqual((await ask({ send: "new-signup" })).to, ["app@example.invalid"]);
  assert.equal((await ask({ send: "confirm" })).status, 404);

  assert.equal((await saveRoute("ark:new-signup", ["mine@example.invalid"], 0, "t")).ok, true);
  assert.equal((await ask({ emails: [{ ...email, to: ["other@example.invalid"] }] })).status, 200);
  assert.deepEqual((await ask({ send: "new-signup" })).to, ["mine@example.invalid"]);
  const rows = (await readEmails()).rows.filter((r) => r.app === "ark");
  assert.deepEqual(rows.map((r) => [r.kind, r.to, r.sent?.week]), [["ark:new-signup", ["mine@example.invalid"], 2]], "an email that left the list is gone");

  assert.equal((await saveRoute("ark:new-signup", [], rows[0].version, "t")).ok, true);
  assert.deepEqual((await ask({ send: "new-signup" })).to, []);
  assert.equal((await readEmails()).rows.find((r) => r.kind === "ark:new-signup")!.sent!.week, 2, "a switched-off email isn't counted");
});

test("an app can't list an outside service, a wrong address or the same id twice", () => {
  assert.equal(appCall.safeParse({ emails: [{ ...email, category: "services" }] }).success, false);
  assert.equal(appCall.safeParse({ emails: [{ ...email, to: ["nobody"] }] }).success, false);
  assert.equal(appCall.safeParse({ emails: [email, email] }).success, false);
});

test("the table at the top puts each email under every inbox it goes to, and says what is off", () => {
  const row = (kind: string, name: string, to: string[], more: Partial<EmailRow> = {}): EmailRow => ({ kind, app: kind.split(":")[0], category: "alerts", name, subject: "s", about: "a", often: "o", to, version: 0, needed: false, sent: null, ...more });
  const s = byInbox([
    row("ark:crash", "Crash alert", ["tech@example.invalid"]),
    row("home:crash", "Crash alert", ["tech@example.invalid", "sales@example.invalid"]),
    row("hub:contact", "Contact form", ["sales@example.invalid"], { category: "messages" }),
    row("service:host", "Host notices", ["old@example.invalid"], { category: "services", fixed: "Until it is forwarded", url: "https://example.invalid/" }),
    row("works:key", "Key reminder", []),
    row("ark:account", "Account emails", [], { fixed: "Goes to the account" }),
  ]);
  assert.deepEqual(s.inboxes.map((i) => [i.address, i.count]), [["sales@example.invalid", 2], ["tech@example.invalid", 2], ["old@example.invalid", 1]]);
  assert.deepEqual(s.inboxes[1].lines, [{ category: "alerts", title: "Problems and alerts", names: ["Crash alert (2 apps)"] }]);
  assert.equal(s.inboxes[2].lines[0].note, "Until it is forwarded");
  assert.deepEqual([s.off, s.own], [["Key reminder"], 1]);
});
