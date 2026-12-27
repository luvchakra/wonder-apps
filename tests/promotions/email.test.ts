import assert from "node:assert/strict";
import { test } from "node:test";
import { inkOn, render } from "../../src/lib/promotions/render";
import { address, brand, change, parseRecipients, wording } from "../../src/lib/promotions/schema";
import { sampleBrand, sampleWording } from "./sample";

test("the email carries the app's name, logo, colour and the way to say no", () => {
  const m = render(sampleWording(), sampleBrand(), "Example College", "cid:logo");
  assert.equal(m.subject, "For Example College");
  for (const part of ["Sample App", 'src="cid:logo"', "#2b3fae", "You help Example College.", "<li", "<b>Courses:</b>", 'href="https://app.example/start"', "The Sample App team", "no thanks"]) assert.ok(m.html.includes(part), part);
  for (const part of ["You help Example College.", "- Courses: free", "Have a look: https://app.example/start", "no thanks"]) assert.ok(m.text.includes(part), part);
  assert.doesNotMatch(m.text, /\*\*|<|\{org\}/);
});

test("text in the wording, brand or organisation can't become markup", () => {
  const evil = '<img src=x onerror="1">$&';
  const m = render(sampleWording({ body: evil + " {org}", why: evil }), sampleBrand({ name: evil, about: evil }), evil, "");
  assert.doesNotMatch(m.html, /<img/);
  assert.ok(m.text.includes(`${evil} ${evil}`));
});

test("button words are readable on any colour", () => {
  assert.equal(inkOn("#2b3fae"), "#ffffff");
  assert.equal(inkOn("#ffd400"), "#111111");
});

test("bullets and paragraphs split where the writer put them", () => {
  const { html } = render(sampleWording({ body: "One\ntwo\n\nIntro:\n- a\n- b\nAfter" }), sampleBrand(), "", "");
  assert.match(html, /One<br>two<\/p><p[^>]*>Intro:<\/p><ul[^>]*><li[^>]*>a<\/li><li[^>]*>b<\/li><\/ul><p[^>]*>After/);
});

test("nothing that could add a header, a second recipient or an unsafe link is accepted", () => {
  for (const a of ["a@b.example\r\nBcc: c@d.example", "a@b.example,c@d.example", "A <a@b.example>", "a@b", "a b@c.example"]) assert.equal(address.safeParse(a).success, false, a);
  assert.equal(address.parse(" Office@Example.ORG "), "office@example.org");
  assert.equal(brand.safeParse(sampleBrand({ name: "A\r\nBcc: x" })).success, false);
  assert.equal(brand.safeParse(sampleBrand({ site: "javascript:alert(1)" })).success, false);
  assert.equal(brand.safeParse(sampleBrand({ logo: "data:image/svg+xml;base64,AAAA" })).success, false);
  assert.equal(wording.safeParse(sampleWording({ subject: "a\nb" })).success, false);
  assert.equal(wording.safeParse(sampleWording({ link: "" })).success, false);
  assert.equal(change.safeParse({ action: "send", id: "x", version: 1, brandVersion: 1, to: ["a@b.example"], org: "" }).success, false);
});

test("a pasted list: one per line, repeats dropped, unreadable lines named", () => {
  const r = parseRecipients("a@b.example, College, Pune\n\nA@B.example\nc@d.example\ne@f.example\tCharity\nnot an address\n");
  assert.deepEqual(r.people, [{ to: "a@b.example", org: "College, Pune" }, { to: "c@d.example", org: "" }, { to: "e@f.example", org: "Charity" }]);
  assert.deepEqual(r.bad, ["not an address"]);
});

test("links to our own sites say which email they came from; others are left alone", () => {
  const m = render(sampleWording({ link: "https://works.wonderapps.biz/learn?a=1" }), sampleBrand(), "", "", "one");
  assert.ok(m.text.includes("https://works.wonderapps.biz/learn?a=1&utm_source=email&utm_medium=email&utm_campaign=one"));
  assert.ok(render(sampleWording({ link: "https://notwonderapps.biz/" }), sampleBrand(), "", "", "one").text.includes("Have a look: https://notwonderapps.biz/\n"));
});

test("a name that starts with The isn't given a second one", () => {
  const m = render(sampleWording(), sampleBrand({ name: "The Sample" }), "", "");
  for (const x of [m.html, m.text]) assert.ok(x.includes("The Sample team") && !x.includes("The The"));
});

test("a line can name its own email", () => {
  const r = parseRecipients("a@b.example, College, Pune | wise-early\nc@d.example|one\ne@f.example, Charity |");
  assert.deepEqual(r, { people: [{ to: "a@b.example", org: "College, Pune", email: "wise-early" }, { to: "c@d.example", org: "", email: "one" }, { to: "e@f.example", org: "Charity" }], bad: [] });
});
