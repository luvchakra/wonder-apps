import assert from "node:assert/strict";
import { after, before, mock, test } from "node:test";
import nodemailer from "nodemailer";
import pg from "pg";
import { newAccounts, newToolUses } from "@/lib/notices/changes";
import { toolUseEmail } from "@/lib/notices/email";
import { origin, outcome, toolUses } from "@/lib/usage/uses";

test("a source that becomes known later is no new account", () => {
  assert.deepEqual(newAccounts({ "2026-12-27|unknown|": 1 }, { "2026-12-27|youtube|ww-p1": 1 }, "2026-12-20"), []);
  assert.deepEqual(newAccounts({ "2026-12-27|unknown|": 1 }, { "2026-12-27|youtube|ww-p1": 1, "2026-12-27|unknown|": 1 }, "2026-12-20"), [{ what: 'YouTube, link "ww-p1"', n: 1 }]);
});

test("a deleted account doesn't hide one that joined on another day, and old days are no news", () => {
  assert.deepEqual(newAccounts({ "2026-12-26|google|": 2 }, { "2026-12-26|google|": 1, "2026-12-27|direct|": 1 }, "2026-12-20"), [{ what: "Direct, no trace", n: 1 }]);
  assert.deepEqual(newAccounts({}, { "2026-12-01|google|": 5 }, "2026-12-20"), []);
});

test("tool use says how far it got, where it came from and how often the tool is used", () => {
  const day = "2026-12-27";
  const merge = "/tools/merge-pdf";
  const seen = { [`${day}|file|${merge}`]: 1, "2026-12-24|done|/tools/merge-pdf|Phone|": 2, "2026-12-20|file|/tools/merge-pdf": 9 };
  const now = { ...seen, [`${day}|file|${merge}|Phone|Google`]: 1, [`${day}|next|${merge}|/tools/split-pdf`]: 1, [`${day}|click|wonderworks|${merge}`]: 1 };
  const news = newToolUses(seen, now, "2026-12-20", day);
  assert.equal(news.length, 1);
  assert.deepEqual([news[0].today, news[0].week, news[0].weekSaved], [2, 4, 2]);
  const { text, html } = toolUseEmail({ news, since: new Date("2026-12-27T17:20:00Z"), now: new Date("2026-12-27T17:35:00Z"), timeZone: "Asia/Kolkata", origin: "https://example.test" });
  assert.match(text, /Opened a file\. No result saved yet\. On a phone, came from Google\./);
  assert.match(text, /before this: Split PDF/);
  assert.match(text, /Then opened: WonderWorks\./);
  assert.match(text, /used 2 times today and 4 times in the last 7 days\. A result was saved 2 times/);
  assert.match(text, /Between 10:50 pm and 11:05 pm, 27 Dec, India time/);
  assert.match(html, /<li>Opened a file/);
  // A click or a page alone is no use of a tool.
  assert.deepEqual(newToolUses(seen, { ...seen, [`${day}|click|wonderworks|${merge}`]: 1 }, "2026-12-20", day), []);
});

test("a file that a tool can't handle is an error, not a finished use", () => {
  const [use] = toolUses([
    { day: "2026-12-27", kind: "file", name: "/tools/merge-pdf", detail: "Computer|", n: 1 },
    { day: "2026-12-27", kind: "failed", name: "/tools/merge-pdf", detail: "Computer|", n: 1 },
  ]);
  assert.equal(outcome(use.groups[0]), "Opened a file. The tool showed an error. No result saved yet.");
  assert.equal(origin(use.groups[0]), "On a computer.");
});

type Sent = { to: string[]; subject: string; html: string; messageId: string };
const sent: Sent[] = [];
let mailDown = false;
mock.method(nodemailer, "createTransport", () => ({ sendMail: async (m: Sent) => { if (mailDown) throw new Error("mail is down"); sent.push(m); } }));

let db: { url: string; dbUrl: string; writeKey: string; stop: () => Promise<void> };
before(async () => {
  const { startTestDb } = (await import("../../scripts/test-db.mjs" as string)) as { startTestDb: () => Promise<typeof db> };
  db = await startTestDb();
  Object.assign(process.env, { WONDERAPPS_SUPABASE_URL: db.url, WONDERAPPS_SUPABASE_PUBLISHABLE_KEY: "test", PROGRESS_WRITE_KEY: db.writeKey, WONDERWORKS_DATABASE_URL: db.dbUrl, SMTP_PASS: "test" });
});
after(() => db?.stop());

test("one email per new account and tool use, none on the first look, and a failed send is tried again", async () => {
  const { runNotices } = await import("@/lib/notices/run");
  let tools = ["owner@example.invalid"];
  const run = () => runNotices({ accounts: ["owner@example.invalid"], tools });
  const c = new pg.Client({ connectionString: db.dbUrl });
  await c.connect();
  try {
    await c.query(`create schema if not exists wonderapps_dashboard`);
    await c.query(`create table wonderapps_dashboard.t (day date default (now() at time zone 'Asia/Kolkata')::date, source text, medium text default '', campaign text default '', landing text default '/', members bigint default 1)`);
    await c.query(`create view wonderapps_dashboard.new_members_by_source as select * from wonderapps_dashboard.t`);
    await c.query(`insert into wonderapps_dashboard.t (source) values ('google')`);

    const first = await run();
    assert.equal(first["accounts-wonderworks"], "first");
    assert.equal(first["accounts-waysofwise"], "not_connected");
    assert.equal(first.tools, "first");
    assert.equal((await run())["accounts-wonderworks"], "nothing");
    assert.equal(sent.length, 0);

    await c.query(`insert into wonderapps_dashboard.t (source) values ('instagram')`);
    mailDown = true;
    assert.equal((await run())["accounts-wonderworks"], "failed");
    mailDown = false;
    assert.equal((await run())["accounts-wonderworks"], "sent");
    assert.equal((await run())["accounts-wonderworks"], "nothing");
    assert.equal(sent.length, 1);
    assert.match(sent[0].subject, /^New account on WonderWorks, /);
    assert.match(sent[0].html, /<li>Instagram<\/li>/);
    assert.deepEqual(sent[0].to, ["owner@example.invalid"]);

    await c.query(`insert into private.site_usage (day, kind, name, n) values ((now() at time zone 'Asia/Kolkata')::date, 'file', '/tools/merge-pdf', 1), ((now() at time zone 'Asia/Kolkata')::date, 'view', '/tools/merge-pdf', 4)`);
    assert.equal((await run()).tools, "sent");
    assert.equal((await run()).tools, "nothing");
    assert.equal(sent.length, 2);
    assert.match(sent[1].subject, /^Someone used .+ on WonderApps, /);
    assert.notEqual(sent[0].messageId, sent[1].messageId);

    // Switched off: nothing is sent, and switching it on again doesn't report what happened meanwhile.
    tools = [];
    await c.query(`update private.site_usage set n = n + 1 where kind = 'file'`);
    assert.equal((await run()).tools, "off");
    tools = ["owner@example.invalid"];
    assert.equal((await run()).tools, "nothing");
    assert.equal(sent.length, 2);
    assert.deepEqual((await c.query(`select kind, n from private.email_sent order by kind`)).rows, [{ kind: "hub:accounts", n: 1 }, { kind: "hub:tools", n: 1 }]);
  } finally {
    await c.end();
  }
});
