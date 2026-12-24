import { z } from "zod";

/**
 * The shape of the investor material on /dashboard/pitch. The content is private and lives only
 * in the database (migration 0013): never put any of it in this repository, which is public.
 */

const text = (max: number) => z.string().max(max);
const line = text(400);
const hex = z.string().regex(/^[0-9A-F]{6}$/);
const image = z.string().regex(/^[a-z0-9-]{1,60}$/);

const point = z.object({ h: text(120), b: text(400) });
const source = z.object({ label: text(300), url: z.string().regex(/^https:\/\//).max(600) });

/** Every slide has a title that states its point, and notes for whoever presents it. */
const head = { eyebrow: text(60).default(""), title: text(160), notes: text(3000).default(""), foot: text(300).default("") };

export const slide = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("cover"), ...head, line: text(300), image }),
  z.object({ kind: z.literal("points"), ...head, lead: text(400).default(""), items: z.array(point).min(2).max(4) }),
  z.object({ kind: z.literal("steps"), ...head, items: z.array(point).min(3).max(5) }),
  z.object({ kind: z.literal("product"), ...head, image, caption: text(200), items: z.array(point).min(2).max(4) }),
  z.object({ kind: z.literal("figures"), ...head, items: z.array(z.object({ value: text(24), label: text(200), source: text(160) })).min(2).max(4), so: text(400).default("") }),
  z.object({ kind: z.literal("table"), ...head, cols: z.array(text(60)).min(2).max(5), widths: z.array(z.number().positive()).max(5).optional(), rows: z.array(z.array(text(240)).min(2).max(5)).min(2).max(8), highlight: z.boolean().default(false), after: text(400).default("") }),
  z.object({ kind: z.literal("status"), ...head, stats: z.array(z.object({ value: text(24), label: text(120) })).min(2).max(4), done: z.array(line).min(1).max(5), next: z.array(line).min(1).max(5) }),
  z.object({ kind: z.literal("columns"), ...head, cols: z.array(z.object({ h: text(60), sub: text(80).default(""), items: z.array(line).min(1).max(5) })).min(2).max(4) }),
  z.object({ kind: z.literal("money"), ...head }),
  z.object({ kind: z.literal("team"), ...head, needs: z.array(point).min(1).max(3) }),
  z.object({ kind: z.literal("ask"), ...head, uses: z.array(z.object({ label: text(80), pct: z.number().min(0).max(100) })).min(2).max(5), goals: z.array(line).min(1).max(4) }),
  z.object({ kind: z.literal("sources"), ...head, items: z.array(source).min(1).max(14) }),
]);
export type Slide = z.infer<typeof slide>;

const theme = z.object({ accent: hex, dark: hex, soft: hex, ink: hex, muted: hex, second: hex });

const rate = z.number().min(0).max(5);
const amount = z.number().min(0).max(1e9);
const three = z.tuple([amount, amount, amount]);
/** What the financial model starts from. All money is in rupees. Three values mean year 1, 2 and 3. */
export const modelInputs = z.object({
  start: z.string().regex(/^\d{4}-\d{2}$/),
  customer: text(40),
  price: amount,
  priceNote: text(200),
  feePct: rate,
  aiCost: amount,
  supportCost: amount,
  firstNew: amount,
  growth: z.tuple([rate, rate, rate]),
  churn: rate,
  acquisition: amount,
  people: three,
  salary: amount,
  overhead: three,
  setup: amount,
});
export type ModelInputs = z.infer<typeof modelInputs>;

export const ROOM_STATUS = { ready: "Ready", draft: "Draft", missing: "Missing" } as const;
const roomStatus = z.enum(["ready", "draft", "missing"]);
const roomItem = z.object({ id: z.string().regex(/^[a-z0-9-]{1,40}$/), group: text(60), title: text(160), why: text(400), status: roomStatus });

export const DOCS = {
  onepager: { name: "One-pager", file: "One-Pager", use: "The first thing to send. One page an investor can forward." },
  memo: { name: "Investor memo", file: "Investor-Memo", use: "The full argument in writing, for a partner who wasn't in the meeting." },
  qa: { name: "Investor questions", file: "Investor-QA", use: "The hard questions, with honest answers. Read it before a call." },
  emails: { name: "Intro emails", file: "Intro-Emails", use: "A forwardable introduction, a first email and a follow-up. Nothing here is sent." },
} as const;
export type DocKey = keyof typeof DOCS;
export const isDoc = (k: string): k is DocKey => Object.hasOwn(DOCS, k);

/** Only the founder can fill these in. An empty one shows as a marked gap in every file. */
export const ANSWERS = {
  raise: { label: "How much to raise", hint: "For example ₹1.5 crore", max: 60 },
  instrument: { label: "How investors put money in", hint: "For example equity, or iSAFE. Ask the CA first", max: 80 },
  runway: { label: "How long it should last", hint: "For example 18 months", max: 40 },
} as const;
export const COMPANY = {
  founder: { label: "Founder, as investors should see it", hint: "Left empty, the decks say the founder is introduced in the meeting", max: 120, long: false },
  background: { label: "Founder's background", hint: "Two or three lines: relevant work, and why these products", max: 500, long: true },
  others: { label: "Anyone else on the team, and advisors", hint: "Name, role, one line each", max: 500, long: true },
  legal: { label: "Company name and status", hint: "For example the registered name, once it exists", max: 160, long: false },
  contact: { label: "Contact address on the decks", hint: "connect@wonderapps.biz", max: 120, long: false },
} as const;
export type AnswerKey = keyof typeof ANSWERS;
export type CompanyKey = keyof typeof COMPANY;

const answers = z.object({ raise: text(60).default(""), instrument: text(80).default(""), runway: text(40).default("") });
export const company = z.object({ founder: text(120).default(""), background: text(500).default(""), others: text(500).default(""), legal: text(160).default(""), contact: text(120).default("") });
export type Company = z.infer<typeof company>;

export const pack = z.object({
  name: text(60),
  order: z.number(),
  line: text(300),
  hold: text(400).default(""),
  ready: z.boolean().default(false),
  theme,
  logo: image,
  logoDark: image,
  slides: z.array(slide).min(8).max(24),
  docs: z.object({ onepager: text(20_000), memo: text(60_000), qa: text(60_000), emails: text(20_000) }),
  model: modelInputs,
  room: z.array(roomItem).max(60),
  answers: answers.default({ raise: "", instrument: "", runway: "" }),
});
export type Pack = z.infer<typeof pack> & { id: string; version: number; updatedAt: string };

const id = z.string().regex(/^[a-z]{2,20}$/);
const version = z.number().int().min(0);
const trimmed = (max: number) => z.string().trim().max(max);
/** The only changes the page can make. */
export const change = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("answers"), id, version, answers: z.strictObject({ raise: trimmed(60), instrument: trimmed(80), runway: trimmed(40) }) }),
  z.strictObject({ action: z.literal("ready"), id, version, ready: z.boolean() }),
  z.strictObject({ action: z.literal("room"), id, version, item: text(40), status: roomStatus }),
  z.strictObject({ action: z.literal("company"), version, company: z.strictObject({ founder: trimmed(120), background: trimmed(500), others: trimmed(500), legal: trimmed(160), contact: trimmed(120) }) }),
]);
export type Change = z.infer<typeof change>;
