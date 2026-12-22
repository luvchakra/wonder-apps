import assert from "node:assert/strict";
import { test } from "node:test";
import { hiddenRedirects, publicCopy } from "../src/content/visibility";

const HIDDEN = ["wonderid"];

test("a hidden product leaves every list and the count follows", () => {
  assert.equal(
    publicCopy("WonderApps is an investor portfolio of five AI-native startups — WonderHome, WonderJobs, Wonder Creator, WonderArk and WonderID.", HIDDEN),
    "WonderApps is an investor portfolio of four AI-native startups — WonderHome, WonderJobs, Wonder Creator and WonderArk.",
  );
  assert.equal(publicCopy("a link to WonderHome, WonderJobs, WonderArk or WonderID, you leave", HIDDEN), "a link to WonderHome, WonderJobs or WonderArk, you leave");
  assert.equal(publicCopy("WonderArk · WonderID", HIDDEN), "WonderArk");
  assert.equal(publicCopy("WonderHome, WonderArk and Wonder Creator", ["wonderhome"]), "WonderArk and Wonder Creator");
  assert.equal(publicCopy("Five AI-native startups across five markets.", HIDDEN), "Four AI-native startups across four markets.");
});

test("a count of something else is left alone", () => {
  assert.equal(publicCopy("One portal. Five modules. five hours a day", HIDDEN), "One portal. Five modules. five hours a day");
});

test("with nothing hidden, copy and addresses are untouched", () => {
  const s = "Five startups: WonderArk and WonderID";
  assert.equal(publicCopy(s, []), s);
  assert.deepEqual(hiddenRedirects([]), []);
});

test("a hidden product's page, earlier address, print view and deck file all go home, temporarily", () => {
  const r = hiddenRedirects(HIDDEN);
  assert.deepEqual(r.map((x) => x.source), ["/startups/wonderid", "/startups/wonderagent", "/decks/wonderid/print", "/decks/wonderid-investor-deck.pdf"]);
  assert.ok(r.every((x) => x.destination === "/" && !x.permanent));
});
