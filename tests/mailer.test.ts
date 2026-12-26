import assert from "node:assert/strict";
import { mock, test } from "node:test";
import nodemailer from "nodemailer";
import { sendMail } from "../src/lib/mailer";

process.env.SMTP_PASS = "test";
const mail = { to: ["a@example.invalid"], subject: "s", text: "t", html: "h" };

/** A mail server that answers each try with the next outcome: an error to throw, or null for success. */
function server(outcomes: (object | null)[]) {
  let tries = 0;
  mock.method(nodemailer, "createTransport", () => ({
    sendMail: async () => {
      const e = outcomes[tries++];
      if (e) throw Object.assign(new Error("failed"), e);
    },
  }));
  return () => tries;
}

test("a mail server that doesn't answer is tried once more", async () => {
  const tries = server([{ code: "ETIMEDOUT", timeoutType: "CONNECT_TIMEOUT" }, null]);
  assert.deepEqual(await sendMail(mail), { ok: true });
  assert.equal(tries(), 2);
});

test("two failed connections are reported, not tried for ever", async () => {
  const tries = server([{ timeoutType: "GREETING_TIMEOUT" }, { timeoutType: "GREETING_TIMEOUT" }, null]);
  assert.equal((await sendMail(mail)).ok, false);
  assert.equal(tries(), 2);
});

test("a failure after connecting is never retried, because the email may have gone", async () => {
  for (const e of [{ code: "ETIMEDOUT", timeoutType: "SOCKET_TIMEOUT" }, { code: "ESOCKET" }, { code: "EAUTH" }]) {
    const tries = server([e, null]);
    assert.equal((await sendMail(mail)).ok, false);
    assert.equal(tries(), 1);
  }
});
