import assert from "node:assert/strict";
import { mock, test } from "node:test";
import nodemailer from "nodemailer";
import { seal } from "../../src/lib/connections/vault";
import { sendOne, sendTest } from "../../src/lib/promotions/send";
import { readPromotions } from "../../src/lib/promotions/store";
import { captureLogs, json, scriptedFetch } from "../careers/helpers";
import { sampleBrand, sampleWording } from "./sample";

process.env.PROGRESS_WRITE_KEY = "write-key";
process.env.CONNECTIONS_KEY_SECRET = "x".repeat(40);
const PASSWORD = "abcdabcdabcdabcd";
const PNG = "data:image/png;base64,iVBORw0KGgo=";
const row = (id: string, data: unknown, version = 1) => ({ id, data, version, updated_at: "2026-12-26T00:00:00Z", updated_by: "a@example.invalid" });
const rows = (over: { brand?: object; wording?: object } = {}) => [
  row("mailbox", { address: "promo@example.invalid", daily: 5, sealed: seal("promotions:mailbox", Buffer.from(PASSWORD)) }),
  row("brand-wonderworks", { ...sampleBrand({ logo: PNG }), ...over.brand }, 2),
  row("email-one", { ...sampleWording(), ...over.wording }, 3),
];
const ask = { id: "one", version: 3, brandVersion: 2, to: "office@college.example", org: "Example College" };

/** Runs one send against scripted database answers and a mail server that throws `error`, if given. */
async function run(answers: Parameters<typeof scriptedFetch>[0], fn: () => Promise<unknown>, error?: object) {
  const mails: { from: unknown; to: string[]; subject: string; html: string; attachments: { cid: string }[]; headers: Record<string, string> }[] = [];
  const boxes: { host: string; auth: { user: string; pass: string } }[] = [];
  mock.method(nodemailer, "createTransport", (box: (typeof boxes)[number]) => {
    boxes.push(box);
    return {
      sendMail: async (m: (typeof mails)[number]) => {
        mails.push(m);
        if (error) throw Object.assign(new Error("failed for office@college.example"), error);
      },
    };
  });
  const s = scriptedFetch(answers);
  const orig = globalThis.fetch;
  globalThis.fetch = s.f;
  try {
    const out = await captureLogs(fn);
    return { ...out, mails, boxes, calls: s.calls.map((c) => ({ fn: String(c.url).split("/rpc/")[1], body: JSON.parse(c.body ?? "{}") })) };
  } finally {
    globalThis.fetch = orig;
  }
}
const claimed = () => json(200, [{ outcome: "ok", send_id: 7 }]);

test("one email: reserved first, sent as the app through the shared mailbox, then recorded", async () => {
  const r = await run([json(200, rows()), claimed, json(200, null)], () => sendOne(ask, "a@example.invalid"));
  assert.deepEqual(r.result, { outcome: "sent" });
  assert.deepEqual(r.calls.map((c) => c.fn), ["promo_read", "promo_claim", "promo_finish"]);
  assert.deepEqual([r.calls[1].body.p_app, r.calls[1].body.p_daily, r.calls[1].body.p_per_person, r.calls[2].body.p_status], ["wonderworks", 5, 2, "sent"]);
  assert.deepEqual([r.boxes[0].host, r.boxes[0].auth], ["smtp.gmail.com", { user: "promo@example.invalid", pass: PASSWORD }]);
  assert.deepEqual([r.mails[0].from, r.mails[0].to, r.mails[0].subject], [{ name: "Sample App", address: "promo@example.invalid" }, ["office@college.example"], "For Example College"]);
  assert.ok(r.mails[0].html.includes(`cid:${r.mails[0].attachments[0].cid}`));
  assert.match(r.mails[0].headers["List-Unsubscribe"], /mailto:promo@example.invalid/);
});

test("nothing leaves when the app is on hold, the page is out of date, or the database says no", async () => {
  const cases: [Parameters<typeof scriptedFetch>[0], object, string][] = [
    [[json(200, rows({ brand: { hold: true } }))], ask, "stopped"],
    [[json(200, rows())], { ...ask, version: 2 }, "stopped"],
    [[json(200, rows())], { ...ask, brandVersion: 1 }, "stopped"],
    [[json(200, rows({ wording: { archived: true } }))], ask, "stopped"],
    [[json(200, rows({ brand: { color: "red" } }))], ask, "stopped"],
    [[json(200, rows().slice(1))], ask, "stopped"],
    [[json(200, rows().filter((x) => x.id !== "brand-wonderworks"))], { ...ask, brandVersion: 0 }, "stopped"],
    [[json(200, rows())], { ...ask, org: "" }, "failed"],
    ...(["no_contact", "already", "enough", "limit"] as const).map((o): (typeof cases)[number] => [[json(200, rows()), json(200, [{ outcome: o, send_id: null }])], ask, o]),
  ];
  for (const [answers, a, expected] of cases) {
    const r = await run(answers, () => sendOne(a as typeof ask, "a@example.invalid"));
    assert.equal((r.result as { outcome: string }).outcome, expected);
    assert.equal(r.mails.length, 0);
  }
});

test("a broken connection counts as sent; a refusal doesn't; addresses and the password are never logged", async () => {
  for (const [error, status, outcome] of [[{ code: "ESOCKET" }, "unknown", "unknown"], [{ code: "EENVELOPE" }, "failed", "failed"], [{ code: "EAUTH" }, "failed", "stopped"]] as const) {
    const r = await run([json(200, rows()), claimed, json(200, null)], () => sendOne(ask, "a@example.invalid"), error);
    assert.equal(r.calls[2].body.p_status, status);
    assert.equal((r.result as { outcome: string }).outcome, outcome);
    assert.doesNotMatch(JSON.stringify([r.logs, r.result]), /college\.example|abcdabcd/);
  }
});

test("a test goes to the person asking, is marked, isn't counted, and works on hold", async () => {
  const r = await run([json(200, rows({ brand: { hold: true } }))], () => sendTest("one", "me@example.invalid"));
  assert.deepEqual(r.result, { outcome: "sent" });
  assert.deepEqual(r.calls.map((c) => c.fn), ["promo_read"]);
  assert.deepEqual([r.mails[0].to, r.mails[0].subject], [["me@example.invalid"], "[Test] For Your organisation"]);
});

test("the page never receives the mailbox password, sealed or open", async () => {
  const r = await run([json(200, rows()), json(200, { last24h: 0, noContact: 0, days: [] })], readPromotions);
  const s = r.result as Awaited<ReturnType<typeof readPromotions>>;
  assert.equal(s.mailbox?.address, "promo@example.invalid");
  assert.doesNotMatch(JSON.stringify(s), /sealed|v1\.|abcdabcd/);
});

test("a copy for review is a separate email, and a copy that fails doesn't change the result", async () => {
  const withCopy = () => rows().map((x) => (x.id === "mailbox" ? { ...x, data: { ...(x.data as object), copyTo: "review@example.invalid" } } : x));
  const r = await run([json(200, withCopy()), claimed, json(200, null)], () => sendOne(ask, "a@example.invalid"));
  assert.deepEqual(r.result, { outcome: "sent", copy: true });
  assert.deepEqual(r.mails.map((m) => m.to), [["office@college.example"], ["review@example.invalid"]]);
  assert.equal(r.mails[1].subject, "[Copy of the email to office@college.example] For Example College");
  assert.doesNotMatch(JSON.stringify(r.mails[0]), /review@/);
  const failed = await run([json(200, withCopy()), claimed, json(200, null)], () => sendOne(ask, "a@example.invalid"), { code: "ESOCKET" });
  assert.deepEqual([failed.result, failed.mails.length], [{ outcome: "unknown" }, 1]);
});

test("a test also goes to the address that gets the copies, once when it's the same person", async () => {
  const withCopy = () => rows().map((x) => (x.id === "mailbox" ? { ...x, data: { ...(x.data as object), copyTo: "review@example.invalid" } } : x));
  const both = await run([json(200, withCopy())], () => sendTest("one", "me@example.invalid"));
  assert.deepEqual(both.mails.map((m) => m.to), [["me@example.invalid", "review@example.invalid"]]);
  const same = await run([json(200, withCopy())], () => sendTest("one", "Review@example.invalid"));
  assert.deepEqual(same.mails.map((m) => m.to), [["Review@example.invalid"]]);
});
