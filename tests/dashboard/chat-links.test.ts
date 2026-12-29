import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { test } from "node:test";
import { activityChat, chatAddress, ticketChat } from "@/lib/dashboard/chat-links";
import { COLLECTIONS } from "@/lib/plans/schema";

const apps = [{ id: "hub", chat: "https://claude.ai/code/project/shared" }, { id: "home", chat: "https://claude.ai/code/project/home" }, { id: "ark" }];

test("a ticket opens its own chat, or else its app's; marketing opens the shared one", () => {
  assert.equal(ticketChat({ app: "home", chat: "https://claude.ai/own" }, apps), "https://claude.ai/own");
  assert.equal(ticketChat({ app: "home" }, apps), apps[1].chat);
  assert.equal(ticketChat({ app: "ark" }, apps), undefined);
  assert.equal(activityChat({}, apps), apps[0].chat);
  assert.equal(activityChat({ chat: "https://claude.ai/own" }, apps), "https://claude.ai/own");
});

test("only Claude addresses are kept, and a wrong one doesn't hide its record", () => {
  for (const bad of ["https://claude.ai.example.com/x", "http://claude.ai/x", "javascript:alert(1)", "https://example.com", 5]) assert.equal(chatAddress.parse(bad), undefined);
  const t = COLLECTIONS.issues.parse({ title: "t", app: "hub", who: "you", status: "you", chat: "nonsense" });
  assert.equal(t.title, "t");
  assert.equal(t.chat, undefined);
});

test("no chat's id is in this public repository", () => {
  let found = "";
  try { found = execFileSync("git", ["grep", "-lE", "chan_[0-9A-Za-z]{20}"], { encoding: "utf8" }); } catch { /* nothing found */ }
  assert.equal(found, "");
});
