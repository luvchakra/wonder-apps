import { z } from "zod";

/** One transaction or expected cost (private.finance_entries, migration 0027). Amounts are whole paise or cents. */
export const APPS = [
  { id: "hub", name: "WonderApps, shared by all" },
  { id: "works", name: "WonderWorks" },
  { id: "wise", name: "The Ways of the Wise" },
  { id: "home", name: "WonderHome" },
  { id: "creator", name: "Wonder Creator" },
  { id: "ark", name: "WonderArk" },
  { id: "id", name: "WonderID" },
] as const;
export type AppId = (typeof APPS)[number]["id"];
export const appName = (id: string) => APPS.find((a) => a.id === id)?.name ?? id;

export const CATEGORIES = {
  hosting: "Hosting and databases",
  ai: "AI services",
  domains: "Domains and email",
  software: "Software and tools",
  marketing: "Marketing and ads",
  content: "Voice, video and images",
  professional: "Lawyer, accountant, other fees",
  taxes: "Taxes and government fees",
  bank: "Bank and payment charges",
  people: "People and contractors",
  equipment: "Equipment",
  sales: "Sales",
  refund: "Refund received",
  capital: "Money put in by the founder",
  other: "Other",
} as const;
export const CURRENCIES = ["INR", "USD", "EUR", "GBP"] as const;
export const REPEATS = { "": "Once", monthly: "Every month", quarterly: "Every 3 months", yearly: "Every year" } as const;
export const MONTHS = { "": 0, monthly: 1, quarterly: 3, yearly: 12 } as const;
export const GST = { unknown: "Not checked yet", none: "No GST on the bill", charged: "GST is on the bill", reverse: "No GST on the bill, we pay it (reverse charge)" } as const;
export const CREDIT = { unknown: "Not decided yet", yes: "Yes", no: "No" } as const;
export const PAID_BY = { "": "Not noted", personal: "The founder's own account or card", business: "The business account" } as const;
export const METHODS = { "": "Not noted", card: "Card", upi: "UPI", bank: "Bank transfer", cash: "Cash", other: "Other" } as const;
export const STATES = { planned: "Upcoming", paid: "Done", cancelled: "Cancelled" } as const;

const keys = <T extends object>(o: T) => Object.keys(o) as [keyof T & string, ...(keyof T & string)[]];
export const isDay = (s: string) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s;
const day = z.string().refine(isDay, "Choose a date.");
const money = z.number().int().min(0).max(1e13);
const text = (max: number) => z.string().trim().max(max);

const shape = z.strictObject({
  app: z.enum(APPS.map((a) => a.id) as [AppId, ...AppId[]]),
  dir: z.enum(["out", "in"]),
  state: z.enum(keys(STATES)),
  title: text(200).min(1, "Say what it is for."),
  party: text(200).min(1, "Say who was paid, or who pays."),
  category: z.enum(keys(CATEGORIES)),
  /** The day the money moved, or is expected to. */
  date: day,
  currency: z.enum(CURRENCIES),
  /** The whole bill, tax included. */
  amount: money.positive("The amount must be more than zero."),
  /** What the bank took or gave in rupees. Null: not known, and never guessed. */
  inr: money.nullable(),
  repeat: z.enum(keys(REPEATS)),
  /** The day of the month a repeating cost started on, so 31 January is followed by 28 February and then 31 March. */
  anchor: z.number().int().min(0).max(31),
  billNo: text(80),
  billDate: z.union([z.literal(""), day]),
  gst: z.enum(keys(GST)),
  gstin: text(15).regex(/^([0-9]{2}[A-Z]{5}[0-9]{4}[A-Z][0-9A-Z]{3}|99[0-9]{2}[A-Z]{3}[0-9]{5}[0-9A-Z]{3}|)$/, "A GSTIN has 15 letters and numbers, as printed on the bill."),
  sac: text(10),
  taxable: money,
  cgst: money,
  sgst: money,
  igst: money,
  credit: z.enum(keys(CREDIT)),
  tds: money,
  paidBy: z.enum(keys(PAID_BY)),
  method: z.enum(keys(METHODS)),
  ref: text(120),
  note: text(1000),
  /** Why it was cancelled. */
  reason: text(300),
});
export type EntryData = z.infer<typeof shape>;

/** Bills are rounded, so the parts may differ from the whole by up to one rupee. */
const ROUNDING = 100;
export const entryData = shape.superRefine((e, ctx) => {
  const no = (path: keyof EntryData, message: string) => ctx.addIssue({ code: "custom", path: [path], message });
  const tax = e.cgst + e.sgst + e.igst;
  if (e.currency === "INR" && e.inr !== null && e.inr !== e.amount) no("inr", "A bill in rupees has one amount.");
  if (e.cgst !== e.sgst) no("cgst", "CGST and SGST are always the same amount.");
  if (e.igst && e.cgst) no("igst", "A bill has either IGST, or CGST and SGST.");
  if (e.gst === "charged" && !tax) no("gst", "Fill in the GST amounts from the bill.");
  if (e.gst === "charged" && Math.abs(e.taxable + tax - e.amount) > ROUNDING) no("taxable", "The amount before tax and the GST don't add up to the whole bill.");
  if (e.gst === "reverse" && Math.abs(e.taxable - e.amount) > ROUNDING) no("taxable", "With reverse charge the amount before tax is the whole bill.");
  if (e.gst === "reverse" && e.dir === "in") no("gst", "Reverse charge is for what we buy.");
  if ((e.gst === "none" || e.gst === "unknown") && tax) no("gst", "There are GST amounts, so say how GST applies.");
  if (e.state === "cancelled" && !e.reason) no("reason", "Say why it is cancelled.");
});

export type Entry = EntryData & { id: string; no: number; version: number; createdAt: string; updatedAt: string; updatedBy: string };
export type Bill = { id: string; entry: string; name: string; type: string; added_at: string; added_by: string };
export type Revision = { entry: string; no: number; version: number; data: Partial<EntryData>; actor: string; at: string };
export type Lock = { locked_to: string | null; actor: string; at: string };

export const number = (no: number) => `F-${String(no).padStart(4, "0")}`;

export const BILL_TYPES = ["application/pdf", "image/png", "image/jpeg", "image/webp"] as const;
/** The server takes requests of up to 4.5 MB, and sending a file makes it a third larger. */
export const MAX_BILL = 3_000_000;
export const bill = z.strictObject({ name: text(160).min(1), type: z.enum(BILL_TYPES), data: z.base64().min(1).max(MAX_BILL / 3 * 4) });
export type NewBill = z.infer<typeof bill>;

export const change = z.discriminatedUnion("action", [
  z.strictObject({ action: z.literal("save"), id: z.uuid(), version: z.number().int().min(0), data: entryData }),
  z.strictObject({ action: z.literal("close"), day: day.nullable() }),
  z.strictObject({ action: z.literal("file"), entry: z.uuid(), file: bill }),
  z.strictObject({ action: z.literal("hide"), id: z.uuid() }),
]);
export type Change = z.infer<typeof change>;

export const blank = (app: AppId, dir: "out" | "in", state: "planned" | "paid", date: string): EntryData => ({
  app, dir, state, title: "", party: "", category: dir === "in" ? "sales" : "hosting", date, currency: "INR", amount: 0, inr: null, repeat: "", anchor: 0,
  billNo: "", billDate: "", gst: "unknown", gstin: "", sac: "", taxable: 0, cgst: 0, sgst: 0, igst: 0, credit: "unknown", tds: 0, paidBy: "", method: "", ref: "", note: "", reason: "",
});
