import assert from "node:assert/strict";
import test from "node:test";
import { compare, inspect, stem } from "../../src/lib/tools/resume-check";

const advert = `We are looking for a Finance Executive to join our team.
Responsibilities: monthly GST and TDS returns, accounts payable, bank reconciliation, and preparing MIS reports.
Requirements: strong knowledge of Tally Prime and MS Excel, 3+ years of experience, communication skills. Vendor management is a plus. Experience with SAP or NetSuite preferred.`;

test("finds what the advert asks for and what the resume lacks", () => {
  const terms = compare("Prepared GST returns and reconciled banks. Accounts payable. Excel, Tally Prime, vendor management.", advert);
  const has = (text: string) => terms.find((t) => t.text.toLowerCase() === text)?.found;
  for (const word of ["gst", "accounts payable", "tally prime", "excel", "vendor management"]) assert.equal(has(word), true, word);
  for (const word of ["tds", "mis", "sap", "netsuite", "communication skills"]) assert.equal(has(word), false, word);
  // Ordinary words of an advert are not skills.
  for (const word of ["team", "experience", "looking", "years", "finance executive"]) assert.equal(has(word), undefined, word);
});

test("forms of a word and usual short names count as the same, near names don’t", () => {
  assert.equal(stem("managing"), stem("managed"));
  const found = (resume: string, wants: string) => compare(resume, wants).map((t) => [t.text, t.found]);
  assert.deepEqual(found("Built with JS and Postgres", "JavaScript, PostgreSQL"), [["JavaScript", true], ["PostgreSQL", true]]);
  assert.deepEqual(found("Five years of JavaScript", "Java"), [["java", false]]);
  assert.deepEqual(found("Machine learning", "ML"), [["machine learning", true]]);
});

test("says what software can’t read", () => {
  const body = `Asha Rao\nWork Experience\n${"word ".repeat(200)}\nEducation\nB.Com\nSkills\nExcel`;
  const facts = inspect({ text: body, pages: 3, outside: "asha@example.invalid" });
  const bad = facts.filter((f) => !f.ok).map((f) => f.text);
  assert.equal(bad.length, 3);
  assert.match(bad[0], /only in the page header/);
  assert.match(bad[1], /No phone number/);
  assert.match(bad[2], /3 pages/);
  assert.ok(inspect({ text: `${body}\nasha@example.invalid +91 98765 43210`, pages: 1, outside: "" }).every((f) => f.ok));
});
