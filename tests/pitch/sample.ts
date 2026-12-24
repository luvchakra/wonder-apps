import { company, pack, type Company, type Pack } from "../../src/lib/pitch/schema";

/** Made-up material for tests. Nothing here comes from a real deck. */
const long = "A sentence that runs on for a while so that it has to wrap onto more lines than one";
const two = [{ h: "First", b: long }, { h: "A second heading that wraps", b: long }];
export const samplePack = (over: object = {}): Pack => ({
  ...pack.parse({
    name: "Sample App",
    order: 1,
    line: "A made-up product",
    theme: { accent: "0B7A5C", dark: "12302A", soft: "EDF7F4", ink: "111827", muted: "4B5563", second: "5B5BD6" },
    logo: "sample-logo",
    logoDark: "sample-logo-dark",
    slides: [
      { kind: "cover", title: "A sample & a <test>", line: long, image: "sample-cover", notes: "Hello" },
      { kind: "points", title: "The problem", lead: long, items: two },
      { kind: "points", title: "The answer", items: [...two, ...two] },
      { kind: "product", title: "The product", image: "sample-cover", caption: "Sample data", items: two },
      { kind: "steps", title: "How it works", items: [...two, { h: "Third", b: long }] },
      { kind: "figures", title: "The market", items: [{ value: "10", label: long, source: "Nobody" }, { value: "1.5 crore", label: "things", source: "Nobody" }], so: "A sum" },
      { kind: "table", title: "Alternatives", cols: ["", "Us", "Them"], rows: [["Price", "₹1", long], ["Speed", "Slow", "Fast"]], highlight: true, after: "So what" },
      { kind: "status", title: "Where it stands", stats: [{ value: "0", label: "customers" }, { value: "1", label: "test" }], done: ["One"], next: [long] },
      { kind: "columns", title: "Plan", cols: [{ h: "Now", sub: "First", items: [long, long] }, { h: "Later", items: ["Then"] }] },
      { kind: "money", title: "The numbers" },
      { kind: "team", title: "The team", needs: two },
      { kind: "ask", title: "The round", uses: [{ label: "Product", pct: 60 }, { label: "Sales", pct: 40 }], goals: ["Goal"] },
      { kind: "sources", title: "Sources", items: [{ label: "Example", url: "https://example.com/?a=1&b=2" }] },
    ],
    docs: { onepager: "## Hello\n\nRaising **{{raise}}**.\n\n- One\n- Two", memo: "| A | B |\n|---|---|\n| 1 | {{need}} |", qa: "PRIVATE-QA", emails: "PRIVATE-EMAIL" },
    model: { start: "2027-04", customer: "family", price: 100, priceNote: "Made up", feePct: 0.03, aiCost: 10, supportCost: 5, firstNew: 50, growth: [0.2, 0.1, 0.05], churn: 0.05, acquisition: 100, people: [1, 2, 2], salary: 50000, overhead: [10000, 10000, 10000], setup: 100000 },
    room: [{ id: "deck", group: "Start", title: "Deck", why: "Always", status: "draft" }, { id: "cap", group: "Start", title: "Shareholders", why: "Always", status: "missing" }],
    ...over,
  }),
  id: "sample",
  version: 3,
  updatedAt: "2026-12-24T00:00:00Z",
});
export const nobody: Company = company.parse({});
